// npx --no-install vite-node scripts/check-storefront-contract.ts > /tmp/storefront.sql
// Run the generated SELECT with a read-only operator connection. Never bind by date alone.
import { MENU_PRODUCTS } from "../src/domain/mp/menu-catalog";

// Pin BOTH identifiers from independent operator review. Do not commit generated SQL.
function uuid(name: string) {
  const value = process.env[name];
  if (!value || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value))
    throw new Error("Missing or invalid UUID for " + name);
  return value;
}
const studio = uuid("CHECK_STUDIO_ID");
const owner = uuid("CHECK_DATA_OWNER_ID");
const literal = (value: string) => "'" + value.replaceAll("'", "''") + "'";
const rows = MENU_PRODUCTS.flatMap((p) => p.skus.map((s) =>
  [p.productId, p.name, s.skuId, s.name, s.netWeightGrams, s.unitLabel, s.priceMinor]
    .map((v) => typeof v === "string" ? literal(v) : v).join(", ")));
if (MENU_PRODUCTS.length !== 7 || rows.length !== 19) throw new Error("Review menu contract");
console.log(`with expected(product_id,product_name,sku_id,sku_name,net_weight_grams,unit_label,price_minor) as (
 values (${rows.join("),\n (")})
), candidate as (
 select id,data_owner_id from public.studios
 where id='${studio}'::uuid and data_owner_id='${owner}'::uuid
 and created_by=data_owner_id
 and exists (select 1 from public.studio_members m join auth.users u on u.id=m.user_id
             where m.studio_id=studios.id and m.user_id=studios.data_owner_id
               and m.role='owner' and m.status='active' and u.email_confirmed_at is not null)
 and name='三兄弟咖啡工作室' and (created_at at time zone 'Asia/Shanghai')::date=date '2026-12-03'
 and archived_at is null and suspended_at is null
), store as (
 select sf.id from public.mp_storefronts sf
 join candidate c on c.id=sf.studio_id and c.data_owner_id=sf.owner_id
 where sf.status='active' and (select count(*) from candidate)=1
), published as (
 select p.* from store s cross join lateral public.mp_read_public_catalog(s.id) p
 where (select count(*) from store)=1
), report as (
 select coalesce(e.sku_id,p.sku_id) sku,
 case when not exists(select 1 from candidate) then 'identity_mismatch'
      when (select count(*) from store)>1 then 'ambiguous_store'
      when e.sku_id is null then 'unexpected'
      when p.sku_id is null then 'unpublished'
      when count(*) over(partition by p.sku_id)>1 then 'duplicate'
      when (e.product_id,e.product_name,e.sku_name,e.net_weight_grams,e.unit_label,e.price_minor)
        is distinct from (p.product_id,p.product_name,p.sku_name,p.net_weight_grams,p.unit_label,p.price_minor)
        or p.price_minor<=0 then 'mismatch'
      when p.in_stock is not true then 'out_of_stock'
      else 'matched' end as result
 from expected e full join published p using(sku_id)
)
select (select count(*) from candidate) studio_candidates,
 (select count(*) from public.skus s join candidate t on t.id=s.studio_id and t.data_owner_id=s.owner_id) internal_skus,
 (select count(*) from public.finished_lots l join candidate t on t.id=l.studio_id and t.data_owner_id=l.owner_id
    where l.quality_status='released' and l.released_bags>l.reserved_bags) available_lots, (select count(*) from store) active_stores,
 result,count(*) sku_count,array_agg(sku order by sku) sku_ids from report group by result order by result;`);
