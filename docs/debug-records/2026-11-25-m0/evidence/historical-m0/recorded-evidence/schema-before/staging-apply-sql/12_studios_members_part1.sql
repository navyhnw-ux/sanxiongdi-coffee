-- =============================================================================
-- Studios + studio_members multi-tenant RLS
-- =============================================================================
-- Assumptions:
-- 1. One studio per distinct historical owner_id during backfill; name from
--    profiles.studio_name or '工作室'; created_by = that owner (must exist in
--    auth.users). Profiles without business rows are also included.
-- 2. owner_id columns are kept for audit/compat; authorization uses studio_id
--    + private.is_studio_member / private.has_studio_role.
-- 3. Write roles for business data: owner, manager, roaster. viewer = read-only.
-- 4. Recipe secrets: recipe_versions, recipe_ingredients, packaging_bom_lines
--    are NOT selectable by viewer. recipes / packaging_boms headers remain
--    visible to active members.
-- 5. inventory_movements / finished_lot_movements: SELECT + INSERT only
--    (existing deny UPDATE/DELETE triggers untouched). audit_logs: SELECT+INSERT.
-- 6. profiles stay id-based (own row); no studio_id; no DELETE policy.
-- 7. Views (e.g. v_inventory_balance_snapshot) are not altered.
-- 8. public.rls_auto_enable() is intentionally not touched.
-- 9. Helpers: SECURITY DEFINER, search_path = '', (select auth.uid()).
-- 10. Invitee email match uses private.current_user_email() (auth.users lookup)
--     because stock supabase/postgres may lack auth.jwt().
-- 11. Idempotent where practical (IF NOT EXISTS / DROP POLICY IF EXISTS).
-- =============================================================================

create schema if not exists private;

-- ========== Core tables ==========

create table if not exists public.studios (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.studio_members (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','manager','roaster','viewer')),
  status text not null default 'active' check (status in ('active','invited','removed')),
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  unique (studio_id, user_id)
);

create table if not exists public.studio_invites (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  email text not null,
  role text not null check (role in ('manager','roaster','viewer')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  invited_by uuid not null references auth.users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists studio_members_user_id_idx on public.studio_members (user_id);
create index if not exists studio_members_studio_id_idx on public.studio_members (studio_id);
create index if not exists studio_invites_studio_id_idx on public.studio_invites (studio_id);
create index if not exists studio_invites_email_idx on public.studio_invites (lower(email));

-- ========== Helpers (SECURITY DEFINER, empty search_path) ==========

create or replace function private.is_studio_member(p_studio_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.studio_members m
    where m.studio_id = p_studio_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create or replace function private.has_studio_role(p_studio_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.studio_members m
    where m.studio_id = p_studio_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$$;

revoke all on function private.is_studio_member(uuid) from public;
revoke all on function private.has_studio_role(uuid, text[]) from public;
grant execute on function private.is_studio_member(uuid) to authenticated;
grant execute on function private.has_studio_role(uuid, text[]) to authenticated;

create or replace function private.current_user_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text from auth.users u where u.id = (select auth.uid());
$$;

revoke all on function private.current_user_email() from public;
grant execute on function private.current_user_email() to authenticated;


-- ========== Add studio_id columns ==========
alter table public.audit_logs add column if not exists studio_id uuid;
alter table public.cost_entries add column if not exists studio_id uuid;
alter table public.cupping_sessions add column if not exists studio_id uuid;
alter table public.cupping_templates add column if not exists studio_id uuid;
alter table public.curve_analysis_runs add column if not exists studio_id uuid;
alter table public.customers add column if not exists studio_id uuid;
alter table public.finished_lot_movements add column if not exists studio_id uuid;
alter table public.finished_lot_reservations add column if not exists studio_id uuid;
alter table public.finished_lots add column if not exists studio_id uuid;
alter table public.green_bean_lots add column if not exists studio_id uuid;
alter table public.green_bean_profiles add column if not exists studio_id uuid;
alter table public.inventory_balances add column if not exists studio_id uuid;
alter table public.inventory_documents add column if not exists studio_id uuid;
alter table public.inventory_movements add column if not exists studio_id uuid;
alter table public.locations add column if not exists studio_id uuid;
alter table public.orders add column if not exists studio_id uuid;
alter table public.packaging_boms add column if not exists studio_id uuid;
alter table public.packaging_materials add column if not exists studio_id uuid;
alter table public.production_runs add column if not exists studio_id uuid;
alter table public.products add column if not exists studio_id uuid;
alter table public.recipes add column if not exists studio_id uuid;
alter table public.roast_batches add column if not exists studio_id uuid;
alter table public.roast_experiments add column if not exists studio_id uuid;
alter table public.roast_files add column if not exists studio_id uuid;
alter table public.roasted_lots add column if not exists studio_id uuid;
alter table public.roaster_machines add column if not exists studio_id uuid;
alter table public.sales_returns add column if not exists studio_id uuid;
alter table public.shipments add column if not exists studio_id uuid;
alter table public.skus add column if not exists studio_id uuid;
alter table public.stocktakes add column if not exists studio_id uuid;
alter table public.suggestion_runs add column if not exists studio_id uuid;
alter table public.suppliers add column if not exists studio_id uuid;
alter table public.inventory_document_lines add column if not exists studio_id uuid;
alter table public.roast_batch_inputs add column if not exists studio_id uuid;
alter table public.roast_batch_events add column if not exists studio_id uuid;
alter table public.cupping_template_versions add column if not exists studio_id uuid;
alter table public.cupping_scores add column if not exists studio_id uuid;
alter table public.cupping_observations add column if not exists studio_id uuid;
alter table public.experiment_variables add column if not exists studio_id uuid;
alter table public.experiment_results add column if not exists studio_id uuid;
alter table public.recipe_versions add column if not exists studio_id uuid;
alter table public.packaging_bom_lines add column if not exists studio_id uuid;
alter table public.production_inputs add column if not exists studio_id uuid;
alter table public.production_outputs add column if not exists studio_id uuid;
alter table public.order_items add column if not exists studio_id uuid;
alter table public.shipment_lines add column if not exists studio_id uuid;
alter table public.sales_return_lines add column if not exists studio_id uuid;
alter table public.stocktake_lines add column if not exists studio_id uuid;
alter table public.recipe_ingredients add column if not exists studio_id uuid;

-- ========== Backfill: one default studio per distinct owner_id ==========

do $$
declare
  r record;
  sid uuid;
  sname text;
begin
  for r in
    select distinct owner_id as oid
    from (

      select id as owner_id from public.profiles
      union select owner_id from public.locations where owner_id is not null
      union select owner_id from public.audit_logs where owner_id is not null
      union select owner_id from public.cost_entries where owner_id is not null
      union select owner_id from public.cupping_sessions where owner_id is not null
      union select owner_id from public.cupping_templates where owner_id is not null
      union select owner_id from public.curve_analysis_runs where owner_id is not null
      union select owner_id from public.customers where owner_id is not null
      union select owner_id from public.finished_lot_movements where owner_id is not null
      union select owner_id from public.finished_lot_reservations where owner_id is not null
      union select owner_id from public.finished_lots where owner_id is not null
      union select owner_id from public.green_bean_lots where owner_id is not null
      union select owner_id from public.green_bean_profiles where owner_id is not null
      union select owner_id from public.inventory_balances where owner_id is not null
      union select owner_id from public.inventory_documents where owner_id is not null
      union select owner_id from public.inventory_movements where owner_id is not null
      union select owner_id from public.orders where owner_id is not null
      union select owner_id from public.packaging_boms where owner_id is not null
      union select owner_id from public.packaging_materials where owner_id is not null
      union select owner_id from public.production_runs where owner_id is not null
      union select owner_id from public.products where owner_id is not null
      union select owner_id from public.recipes where owner_id is not null
      union select owner_id from public.roast_batches where owner_id is not null
      union select owner_id from public.roast_experiments where owner_id is not null
      union select owner_id from public.roast_files where owner_id is not null
      union select owner_id from public.roasted_lots where owner_id is not null
      union select owner_id from public.roaster_machines where owner_id is not null
      union select owner_id from public.sales_returns where owner_id is not null
      union select owner_id from public.shipments where owner_id is not null
      union select owner_id from public.skus where owner_id is not null
      union select owner_id from public.stocktakes where owner_id is not null
      union select owner_id from public.suggestion_runs where owner_id is not null
      union select owner_id from public.suppliers where owner_id is not null

    ) u
  loop
    -- Prefer an existing owner membership (idempotent re-run)
    select m.studio_id into sid
    from public.studio_members m
    where m.user_id = r.oid and m.role = 'owner' and m.status = 'active'
    order by m.created_at
    limit 1;
    if sid is null then
      select studio_id into sid from public.locations where owner_id = r.oid and studio_id is not null limit 1;
    end if;
    if sid is null then
      select coalesce(nullif(trim(p.studio_name), ''), '工作室') into sname
      from public.profiles p where p.id = r.oid;
      if sname is null then sname := '工作室'; end if;

      -- created_by must reference auth.users; if owner is not in auth.users, skip studio create
      if exists (select 1 from auth.users where id = r.oid) then
        insert into public.studios (id, name, created_by)
        values (gen_random_uuid(), sname, r.oid)
        returning id into sid;

        insert into public.studio_members (studio_id, user_id, role, status)
        values (sid, r.oid, 'owner', 'active')
        on conflict (studio_id, user_id) do nothing;
      else
        -- local/demo owner ids without auth.users: still allocate a studio uuid without FK? skip
        continue;
      end if;
    end if;


    update public.audit_logs set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.cost_entries set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.cupping_sessions set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.cupping_templates set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.curve_analysis_runs set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.customers set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.finished_lot_movements set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.finished_lot_reservations set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.finished_lots set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.green_bean_lots set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.green_bean_profiles set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.inventory_balances set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.inventory_documents set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.inventory_movements set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.locations set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.orders set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.packaging_boms set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.packaging_materials set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.production_runs set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.products set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.recipes set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.roast_batches set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.roast_experiments set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.roast_files set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.roasted_lots set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.roaster_machines set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.sales_returns set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.shipments set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.skus set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.stocktakes set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.suggestion_runs set studio_id = sid where owner_id = r.oid and studio_id is null;
    update public.suppliers set studio_id = sid where owner_id = r.oid and studio_id is null;

  end loop;
end $$;

-- Child backfill from parents

update public.inventory_document_lines c
set studio_id = p.studio_id
from public.inventory_documents p
where c.document_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.roast_batch_inputs c
set studio_id = p.studio_id
from public.roast_batches p
where c.roast_batch_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.roast_batch_events c
set studio_id = p.studio_id
from public.roast_batches p
where c.roast_batch_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.cupping_template_versions c
set studio_id = p.studio_id
from public.cupping_templates p
where c.template_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.cupping_scores c
set studio_id = p.studio_id
from public.cupping_sessions p
where c.session_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.cupping_observations c
set studio_id = p.studio_id
from public.cupping_sessions p
where c.session_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.experiment_variables c
set studio_id = p.studio_id
from public.roast_experiments p
where c.experiment_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.experiment_results c
set studio_id = p.studio_id
from public.roast_experiments p
where c.experiment_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.recipe_versions c
set studio_id = p.studio_id
from public.recipes p
where c.recipe_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.packaging_bom_lines c
set studio_id = p.studio_id
from public.packaging_boms p
where c.packaging_bom_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.production_inputs c
set studio_id = p.studio_id
from public.production_runs p
where c.production_run_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.production_outputs c
set studio_id = p.studio_id
from public.production_runs p
where c.production_run_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.order_items c
set studio_id = p.studio_id
from public.orders p
where c.order_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.shipment_lines c
set studio_id = p.studio_id
from public.shipments p
where c.shipment_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.sales_return_lines c
set studio_id = p.studio_id
from public.sales_returns p
where c.return_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.stocktake_lines c
set studio_id = p.studio_id
from public.stocktakes p
where c.stocktake_id = p.id and c.studio_id is null and p.studio_id is not null;


update public.recipe_ingredients ri
set studio_id = rv.studio_id
from public.recipe_versions rv
where ri.recipe_version_id = rv.id and ri.studio_id is null and rv.studio_id is not null;

-- Indexes on studio_id
create index if not exists audit_logs_studio_id_idx on public.audit_logs (studio_id);
create index if not exists cost_entries_studio_id_idx on public.cost_entries (studio_id);
create index if not exists cupping_sessions_studio_id_idx on public.cupping_sessions (studio_id);
create index if not exists cupping_templates_studio_id_idx on public.cupping_templates (studio_id);
create index if not exists curve_analysis_runs_studio_id_idx on public.curve_analysis_runs (studio_id);
create index if not exists customers_studio_id_idx on public.customers (studio_id);
create index if not exists finished_lot_movements_studio_id_idx on public.finished_lot_movements (studio_id);
create index if not exists finished_lot_reservations_studio_id_idx on public.finished_lot_reservations (studio_id);
create index if not exists finished_lots_studio_id_idx on public.finished_lots (studio_id);
create index if not exists green_bean_lots_studio_id_idx on public.green_bean_lots (studio_id);
create index if not exists green_bean_profiles_studio_id_idx on public.green_bean_profiles (studio_id);
create index if not exists inventory_balances_studio_id_idx on public.inventory_balances (studio_id);
create index if not exists inventory_documents_studio_id_idx on public.inventory_documents (studio_id);
create index if not exists inventory_movements_studio_id_idx on public.inventory_movements (studio_id);
create index if not exists locations_studio_id_idx on public.locations (studio_id);
create index if not exists orders_studio_id_idx on public.orders (studio_id);
create index if not exists packaging_boms_studio_id_idx on public.packaging_boms (studio_id);
create index if not exists packaging_materials_studio_id_idx on public.packaging_materials (studio_id);
create index if not exists production_runs_studio_id_idx on public.production_runs (studio_id);
create index if not exists products_studio_id_idx on public.products (studio_id);
create index if not exists recipes_studio_id_idx on public.recipes (studio_id);
create index if not exists roast_batches_studio_id_idx on public.roast_batches (studio_id);
create index if not exists roast_experiments_studio_id_idx on public.roast_experiments (studio_id);
create index if not exists roast_files_studio_id_idx on public.roast_files (studio_id);
create index if not exists roasted_lots_studio_id_idx on public.roasted_lots (studio_id);
create index if not exists roaster_machines_studio_id_idx on public.roaster_machines (studio_id);
create index if not exists sales_returns_studio_id_idx on public.sales_returns (studio_id);
create index if not exists shipments_studio_id_idx on public.shipments (studio_id);
create index if not exists skus_studio_id_idx on public.skus (studio_id);
create index if not exists stocktakes_studio_id_idx on public.stocktakes (studio_id);
create index if not exists suggestion_runs_studio_id_idx on public.suggestion_runs (studio_id);
create index if not exists suppliers_studio_id_idx on public.suppliers (studio_id);
create index if not exists inventory_document_lines_studio_id_idx on public.inventory_document_lines (studio_id);
create index if not exists roast_batch_inputs_studio_id_idx on public.roast_batch_inputs (studio_id);
create index if not exists roast_batch_events_studio_id_idx on public.roast_batch_events (studio_id);
create index if not exists cupping_template_versions_studio_id_idx on public.cupping_template_versions (studio_id);
create index if not exists cupping_scores_studio_id_idx on public.cupping_scores (studio_id);
create index if not exists cupping_observations_studio_id_idx on public.cupping_observations (studio_id);
create index if not exists experiment_variables_studio_id_idx on public.experiment_variables (studio_id);
create index if not exists experiment_results_studio_id_idx on public.experiment_results (studio_id);
create index if not exists recipe_versions_studio_id_idx on public.recipe_versions (studio_id);
create index if not exists packaging_bom_lines_studio_id_idx on public.packaging_bom_lines (studio_id);
create index if not exists production_inputs_studio_id_idx on public.production_inputs (studio_id);
create index if not exists production_outputs_studio_id_idx on public.production_outputs (studio_id);
create index if not exists order_items_studio_id_idx on public.order_items (studio_id);
create index if not exists shipment_lines_studio_id_idx on public.shipment_lines (studio_id);
create index if not exists sales_return_lines_studio_id_idx on public.sales_return_lines (studio_id);
create index if not exists stocktake_lines_studio_id_idx on public.stocktake_lines (studio_id);
create index if not exists recipe_ingredients_studio_id_idx on public.recipe_ingredients (studio_id);
