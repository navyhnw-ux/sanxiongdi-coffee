import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const studio = "11111111-1111-4111-8111-111111111111";
const owner = "22222222-2222-4222-8222-222222222222";

async function loadDrafts(db: PGlite) {
  await db.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
      if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
    end $$;
    create table public.studios (id uuid primary key, created_by uuid);
    create table public.studio_members (
      studio_id uuid references public.studios(id), user_id uuid, role text, status text,
      primary key (studio_id,user_id)
    );
    create table public.products (
      id text primary key,
      studio_id uuid,
      owner_id uuid,
      name text
    );
    create table public.skus (
      id text primary key,
      product_id text references public.products(id),
      studio_id uuid,
      owner_id uuid,
      name text,
      net_weight_grams integer,
      unit_label text
    );
    create table public.production_runs (
      id text primary key, studio_id uuid, owner_id uuid, run_type text, status text,
      completed_at timestamptz, is_demo boolean not null default false
    );
    create table public.finished_lots (
      id text primary key,
      owner_id uuid,
      studio_id uuid,
      sku_id text references public.skus(id),
      lot_code text,
      production_run_id text references public.production_runs(id),
      quality_status text,
      on_hand_bags integer not null default 0,
      pending_bags integer not null default 0,
      released_bags integer not null default 0,
      rejected_bags integer not null default 0,
      quarantined_bags integer not null default 0,
      reserved_bags integer not null default 0,
      is_demo boolean not null default false,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      check (pending_bags + released_bags + rejected_bags + quarantined_bags = on_hand_bags),
      check (reserved_bags <= released_bags)
    );
    create table public.finished_lot_movements (
      id text primary key,
      owner_id uuid,
      studio_id uuid,
      finished_lot_id text,
      movement_type text,
      direction text,
      quantity_bags integer,
      quality_status text,
      balance_after_on_hand integer,
      balance_after_reserved integer,
      reference_type text,
      reference_id text,
      notes text,
      created_at timestamptz not null default now()
    );
  `);
  const supabase = path.join(process.cwd(), "supabase");
  await db.exec(readFileSync(path.join(supabase, "migrations", "20261204022344_mp_consumer_retail_schema.sql"), "utf8"));
  await db.exec(readFileSync(path.join(supabase, "migrations", "20261204070152_mp_gateway_consumer_sessions.sql"), "utf8"));
  await db.exec(readFileSync(path.join(supabase, "drafts", "20261202_mp_retail_rpcs.sql"), "utf8"));
  await db.exec(readFileSync(path.join(supabase, "migrations", "20261204071115_mp_gateway_consumer_orders.sql"), "utf8"));
  await db.exec(readFileSync(path.join(supabase, "migrations", "20261204071629_mp_gateway_public_catalog.sql"), "utf8"));
  await db.exec(readFileSync(path.join(supabase, "migrations", "20261204072053_mp_gateway_merchant_fulfillment.sql"), "utf8"));
  await db.exec(readFileSync(path.join(supabase, "migrations", "20261204072402_mp_gateway_merchant_catalog.sql"), "utf8"));
  await db.exec(readFileSync(path.join(supabase, "migrations", "20261204090028_mp_gateway_published_trace.sql"), "utf8"));
  await db.exec(readFileSync(path.join(supabase, "migrations", "20261204090409_mp_gateway_trace_publication.sql"), "utf8"));
  await db.exec(`
    insert into public.mp_official_menu_skus
      (mp_sku_id, mp_product_id, product_name, sku_name, net_weight_grams, unit_label, price_minor)
    values ('rock_blend_1_227', 'rock_blend_1', '测试拼配', '227g', 227, '袋', 4580);
  `);
}

describe("draft retail RPCs on the deployed consumer table schema", () => {
  it("restricts retail write RPCs to the service role", async () => {
    const db = new PGlite();
    try {
      await loadDrafts(db);
      const { rows } = await db.query(`
        select proname,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as user_execute,
          has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in (
          'mp_write_customer_address', 'mp_bind_catalog_sku', 'mp_create_retail_order',
          'mp_cancel_retail_order', 'mp_post_retail_shipment'
        )
      `);
      expect(rows).toHaveLength(5);
      for (const row of rows) {
        expect(row).toMatchObject({ anon_execute: false, user_execute: false, service_execute: true });
      }
    } finally {
      await db.close();
    }
  }, 60000);

  it("reserves, refuses the last bag twice, cancels, and ships without touching an unmapped twin", async () => {
    const db = new PGlite();
    await loadDrafts(db);
    await db.exec(`
      insert into public.studios (id) values ('${studio}');
      insert into public.mp_storefronts (id, studio_id, owner_id, slug)
      values ('sf-a', '${studio}', '${owner}', 'sf-a');
      insert into public.mp_customer_accounts (id, studio_id, owner_id, storefront_id, preview_subject)
      values ('cus-a', '${studio}', '${owner}', 'sf-a', 'buyer-a'),
             ('cus-b', '${studio}', '${owner}', 'sf-a', 'buyer-b');
      insert into public.products (id, studio_id, owner_id, name)
      values ('prod-name', '${studio}', '${owner}', '经济 · 岩石拼配 1'),
             ('prod-real', '${studio}', '${owner}', '内部规格');
      insert into public.skus (id, product_id, studio_id, owner_id, name, net_weight_grams, unit_label)
      values ('sku-name', 'prod-name', '${studio}', '${owner}', '经济 · 岩石拼配 1', 227, '袋'),
             ('sku-real', 'prod-real', '${studio}', '${owner}', '内部规格', 227, '袋');
      insert into public.finished_lots (
        id, owner_id, studio_id, sku_id, quality_status, on_hand_bags, released_bags, created_at
      ) values
        ('lot-name', '${owner}', '${studio}', 'sku-name', 'released', 5, 5, '2026-12-01T00:00:00Z'),
        ('lot-real', '${owner}', '${studio}', 'sku-real', 'released', 1, 1, '2026-12-01T00:00:00Z');
    `);
    await db.query(`select public.mp_write_customer_address(
      'create', 'cus-a', 'addr-1', '陈一', '13800138000', '上海市', '上海市', '徐汇区', '演示路 1 号',
      true, 'addr-key-1', repeat('a', 64)
    )`);
    await db.query(`select public.mp_write_customer_address(
      'create', 'cus-a', 'addr-2', '陈一', '13800138000', '上海市', '上海市', '徐汇区', '演示路 2 号',
      true, 'addr-key-2', repeat('b', 64)
    )`);
    const defaults = await db.query<{ n: number }>(
      `select count(*)::int as n from public.mp_customer_addresses where account_id = 'cus-a' and is_default`,
    );
    expect(defaults.rows[0]?.n).toBe(1);

    const payload = {
      studioId: studio,
      ownerId: owner,
      storefrontId: "sf-a",
      accountId: "cus-a",
      addressId: "addr-1",
      buyerNote: "",
      expectedTotalMinor: 4580,
      idempotencyKey: "order-key-0001",
      requestHash: "1".repeat(64),
      lines: [{ mpSkuId: "rock_blend_1_227", quantity: 1 }],
    };
    await expect(db.query(`select public.mp_create_retail_order($1::jsonb)`, [JSON.stringify(payload)])).rejects.toThrow(
      /PRODUCT_UNAVAILABLE/,
    );

    await db.query(`select public.mp_bind_catalog_sku($1,$2,'sf-a','rock_blend_1_227','prod-real','sku-real')`, [
      studio,
      owner,
    ]);
    const catalog = () => db.query("select sku_id,price_minor,in_stock from public.mp_read_public_catalog('sf-a')");
    const bind = `select public.mp_bind_merchant_catalog_sku($1,$2,'sf-a','rock_blend_1_227','prod-real','sku-real')`;
    await expect(db.query(bind, [owner, studio])).rejects.toThrow(/FORBIDDEN/);
    await db.query(`insert into public.studio_members values ($1,$2,'manager','active')`, [studio, owner]);
    await db.query(bind, [owner, studio]);
    await db.query(`select public.mp_set_merchant_product_enabled($1,$2,'sf-a','rock_blend_1',false)`, [owner, studio]);
    expect((await catalog()).rows).toHaveLength(0);
    await db.query(`select public.mp_set_merchant_product_enabled($1,$2,'sf-a','rock_blend_1',true)`, [owner, studio]);
    expect((await catalog()).rows).toEqual([{ sku_id: "rock_blend_1_227", price_minor: 4580, in_stock: true }]);

    const traceHash = "8".repeat(64);
    await db.query(`insert into public.mp_trace_publications
      (code_hash,storefront_id,studio_id,owner_id,finished_lot_id,product_name,lot_code,events)
      values ($1,'sf-a',$2,$3,'lot-real','测试拼配','PACK-QA',$4)`, [traceHash, studio, owner,
      JSON.stringify([{ stage: "packed", title: "包装完成", orderId: "private" }, { stage: ["bad"], title: "invalid" }])]);
    const readTrace = async () => (await db.query<{ record: unknown }>(
      "select public.mp_read_public_trace($1) as record", [traceHash],
    )).rows[0].record;
    expect(await readTrace()).toBeNull();
    await db.query("update public.mp_trace_publications set published_by=$1,published_at=now()", [owner]);
    expect(await readTrace()).toEqual({
      productName: "测试拼配", lotCode: "PACK-QA", events: [{ stage: "packed", title: "包装完成" }],
    });
    await db.exec("update public.finished_lots set is_demo=true where id='lot-real'");
    expect(await readTrace()).toBeNull();
    await db.exec("update public.finished_lots set is_demo=false where id='lot-real'");
    await db.exec("update public.mp_trace_publications set revoked_at=now()");
    expect(await readTrace()).toBeNull();
    const approve = "select public.mp_publish_batch_trace($1,$2,'sf-a','lot-real',$3)";
    const approvedHash = "9".repeat(64);
    await expect(db.query(approve, [owner, studio, approvedHash])).rejects.toThrow(/TRACE_NOT_ELIGIBLE/);
    await db.query(`insert into public.production_runs
      (id,studio_id,owner_id,run_type,status,completed_at) values ('pack-run',$1,$2,'packaging','completed',now())`, [studio, owner]);
    await db.exec("update public.finished_lots set production_run_id='pack-run',lot_code='PACK-QA' where id='lot-real'");
    await expect(db.query(approve, ["00000000-0000-0000-0000-000000000000", studio, approvedHash])).rejects.toThrow(/FORBIDDEN/);
    await db.query(approve, [owner, studio, approvedHash]);
    await expect(db.query(approve, [owner, studio, "0".repeat(64)])).rejects.toThrow(/TRACE_ALREADY_PUBLISHED/);
    const approved = await db.query("select public.mp_read_public_trace($1) as record", [approvedHash]);
    expect(approved.rows[0]).toMatchObject({ record: { lotCode: "PACK-QA", events: [{ stage: "packed" }] } });
    await db.query("select public.mp_revoke_batch_trace($1,$2,'sf-a','lot-real')", [owner, studio]);
    expect((await db.query("select public.mp_read_public_trace($1) as record", [approvedHash])).rows[0]).toEqual({ record: null });

    const orderRows = () => db.query(`
      select
        (select count(*)::int from public.mp_orders) as orders,
        (select count(*)::int from public.mp_order_reservations) as reservations,
        (select count(*)::int from public.finished_lot_movements) as movements
    `);
    // Both lines initially see one bag. The second reservation must roll back the first.
    const overbooked = { ...payload, expectedTotalMinor: 9160, lines: [...payload.lines, ...payload.lines] };
    await expect(db.query(`select public.mp_create_retail_order($1::jsonb)`, [
      JSON.stringify(overbooked),
    ])).rejects.toThrow(/INSUFFICIENT_STOCK/);
    expect((await orderRows()).rows).toEqual([{ orders: 0, reservations: 0, movements: 0 }]);

    const created = await db.query<{ r: { orderId: string; idempotent: boolean; paymentStatus: string } }>(
      `select public.mp_create_retail_order($1::jsonb) as r`,
      [JSON.stringify(payload)],
    );
    expect(created.rows[0]?.r.paymentStatus).toBe("offline_pending");
    expect((await catalog()).rows).toEqual([{ sku_id: "rock_blend_1_227", price_minor: 4580, in_stock: false }]);
    expect(created.rows[0]?.r.idempotent).toBe(false);
    const replay = await db.query<{ r: { orderId: string; idempotent: boolean } }>(
      `select public.mp_create_retail_order($1::jsonb) as r`,
      [JSON.stringify(payload)],
    );
    expect(replay.rows[0]?.r.idempotent).toBe(true);
    expect(replay.rows[0]?.r.orderId).toBe(created.rows[0]?.r.orderId);
    await expect(db.query(`select public.mp_create_retail_order($1::jsonb)`, [
      JSON.stringify({ ...payload, buyerNote: "changed", requestHash: "5".repeat(64) }),
    ])).rejects.toThrow(/IDEMPOTENCY_MISMATCH/);
    expect((await orderRows()).rows).toEqual([{ orders: 1, reservations: 1, movements: 1 }]);


    const second = { ...payload, idempotencyKey: "order-key-0002", requestHash: "2".repeat(64) };
    await expect(db.query(`select public.mp_create_retail_order($1::jsonb)`, [JSON.stringify(second)])).rejects.toThrow(
      /INSUFFICIENT_STOCK/,
    );
    const reserved = await db.query<{ sku_id: string; reserved_bags: number }>(
      `select sku_id, reserved_bags from public.finished_lots order by sku_id`,
    );
    expect(reserved.rows).toEqual([
      { sku_id: "sku-name", reserved_bags: 0 },
      { sku_id: "sku-real", reserved_bags: 1 },
    ]);

    const orderId = created.rows[0]?.r.orderId ?? "";
    const cancelSql = `select public.mp_cancel_retail_order($1,$2,$3,$4,'cancel-key-1',$5)`;
    await expect(db.query(cancelSql, [studio, owner, "cus-a", orderId, "short"])).rejects.toThrow(/INVALID_INPUT/);
    await expect(db.query(cancelSql, [studio, owner, "cus-b", orderId, "c".repeat(64)])).rejects.toThrow(/NOT_FOUND/);
    await db.query(`select public.mp_cancel_retail_order($1,$2,'cus-a',$3,'cancel-key-1',repeat('c', 64))`, [
      studio,
      owner,
      orderId,
    ]);
    await db.query(`select public.mp_cancel_retail_order($1,$2,'cus-a',$3,'cancel-key-1',repeat('c', 64))`, [
      studio,
      owner,
      orderId,
    ]);
    const released = await db.query<{ reserved_bags: number }>(
      `select reserved_bags from public.finished_lots where id = 'lot-real'`,
    );
    expect(released.rows[0]?.reserved_bags).toBe(0);

    const again = { ...payload, idempotencyKey: "order-key-0003", requestHash: "3".repeat(64) };
    const recreated = await db.query<{ r: { orderId: string } }>(
      `select public.mp_create_retail_order($1::jsonb) as r`,
      [JSON.stringify(again)],
    );
    const nextId = recreated.rows[0]?.r.orderId ?? "";
    const confirm = `select public.mp_confirm_merchant_order($1,$2,$3)`;
    await expect(db.query(confirm, [studio, "00000000-0000-0000-0000-000000000000", nextId])).rejects.toThrow(/FORBIDDEN/);
    await db.query(`update public.studio_members set role='viewer' where studio_id=$1 and user_id=$2`, [studio, owner]);
    await expect(db.query(confirm, [studio, owner, nextId])).rejects.toThrow(/FORBIDDEN/);
    await db.query(`update public.studio_members set role='manager' where studio_id=$1 and user_id=$2`, [studio, owner]);
    await db.query(confirm, [studio, owner, nextId]);
    await db.query(confirm, [studio, owner, nextId]);
    const shipped = await db.query<{ r: { shipmentId: string; idempotent: boolean } }>(
      `select public.mp_ship_merchant_order($1,$2::jsonb) as r`,
      [
        owner,
        JSON.stringify({
          studioId: studio,
          ownerId: owner,
          orderId: nextId,
          carrierName: "顺丰",
          trackingNumber: "SF100",
          idempotencyKey: "ship-key-1",
          requestHash: "4".repeat(64),
        }),
      ],
    );
    const replayShip = await db.query<{ r: { shipmentId: string; idempotent: boolean } }>(
      `select public.mp_ship_merchant_order($1,$2::jsonb) as r`,
      [
        owner,
        JSON.stringify({
          studioId: studio,
          ownerId: owner,
          orderId: nextId,
          carrierName: "顺丰",
          trackingNumber: "SF100",
          idempotencyKey: "ship-key-1",
          requestHash: "4".repeat(64),
        }),
      ],
    );
    expect(replayShip.rows[0]?.r.idempotent).toBe(true);
    expect(replayShip.rows[0]?.r.shipmentId).toBe(shipped.rows[0]?.r.shipmentId);
    const after = await db.query<{ on_hand_bags: number; released_bags: number; reserved_bags: number }>(
      `select on_hand_bags, released_bags, reserved_bags from public.finished_lots where id = 'lot-real'`,
    );
    expect(after.rows[0]).toEqual({ on_hand_bags: 0, released_bags: 0, reserved_bags: 0 });
    const nameLot = await db.query<{ on_hand_bags: number; reserved_bags: number }>(
      `select on_hand_bags, reserved_bags from public.finished_lots where id = 'lot-name'`,
    );
    expect(nameLot.rows[0]).toEqual({ on_hand_bags: 5, reserved_bags: 0 });
  }, 60000);
});

it("issues, rotates and revokes consumer sessions on the deployed table schema", async () => {
  const db = new PGlite();
  try {
    await loadDrafts(db);
    await db.exec(`
      insert into public.studios (id) values ('${studio}');
      insert into public.mp_storefronts (id, studio_id, owner_id, slug, wechat_app_id)
      values ('tf', '${studio}', '${owner}', 'session-test', 'wx_test');
    `);
    const issue = `select * from public.mp_issue_wechat_session('tf',$1,'open-test',null,'Test',$2,$3)`;
    const rotate = `select * from public.mp_rotate_customer_session($1,$2,$3)`;
    const h = (value: string) => value.repeat(64);
    expect((await db.query(issue, ["wrong", h("a"), h("b")])).rows).toHaveLength(0);
    const first = await db.query<{ account_id: string }>(issue, ["wx_test", h("a"), h("b")]);
    expect(first.rows).toHaveLength(1);
    const another = await db.query<{ account_id: string }>(issue, ["wx_test", h("e"), h("f")]);
    expect(another.rows[0]?.account_id).toBe(first.rows[0]?.account_id);
    expect((await db.query(rotate, [h("b"), h("c"), h("d")])).rows).toHaveLength(1);
    expect((await db.query(rotate, [h("b"), h("1"), h("2")])).rows).toHaveLength(0);
    await db.query("select public.mp_revoke_customer_session($1)", [h("c")]);
    expect((await db.query(rotate, [h("d"), h("3"), h("4")])).rows).toHaveLength(0);
    await db.exec("update public.mp_storefronts set status='paused' where id='tf'");
    expect((await db.query(rotate, [h("f"), h("5"), h("6")])).rows).toHaveLength(0);
  } finally {
    await db.close();
  }
}, 60000);
