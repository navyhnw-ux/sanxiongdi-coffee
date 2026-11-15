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

-- FK to studios (nullable until all rows backfilled; add when possible)

do $$ begin
  alter table public.audit_logs
    add constraint audit_logs_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.cost_entries
    add constraint cost_entries_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.cupping_sessions
    add constraint cupping_sessions_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.cupping_templates
    add constraint cupping_templates_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.curve_analysis_runs
    add constraint curve_analysis_runs_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.customers
    add constraint customers_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.finished_lot_movements
    add constraint finished_lot_movements_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.finished_lot_reservations
    add constraint finished_lot_reservations_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.finished_lots
    add constraint finished_lots_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.green_bean_lots
    add constraint green_bean_lots_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.green_bean_profiles
    add constraint green_bean_profiles_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.inventory_balances
    add constraint inventory_balances_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.inventory_documents
    add constraint inventory_documents_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.inventory_movements
    add constraint inventory_movements_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.locations
    add constraint locations_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.orders
    add constraint orders_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.packaging_boms
    add constraint packaging_boms_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.packaging_materials
    add constraint packaging_materials_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.production_runs
    add constraint production_runs_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.products
    add constraint products_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.recipes
    add constraint recipes_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.roast_batches
    add constraint roast_batches_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.roast_experiments
    add constraint roast_experiments_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.roast_files
    add constraint roast_files_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.roasted_lots
    add constraint roasted_lots_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.roaster_machines
    add constraint roaster_machines_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.sales_returns
    add constraint sales_returns_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.shipments
    add constraint shipments_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.skus
    add constraint skus_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.stocktakes
    add constraint stocktakes_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.suggestion_runs
    add constraint suggestion_runs_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.suppliers
    add constraint suppliers_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.inventory_document_lines
    add constraint inventory_document_lines_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.roast_batch_inputs
    add constraint roast_batch_inputs_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.roast_batch_events
    add constraint roast_batch_events_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.cupping_template_versions
    add constraint cupping_template_versions_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.cupping_scores
    add constraint cupping_scores_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.cupping_observations
    add constraint cupping_observations_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.experiment_variables
    add constraint experiment_variables_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.experiment_results
    add constraint experiment_results_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.recipe_versions
    add constraint recipe_versions_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.packaging_bom_lines
    add constraint packaging_bom_lines_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.production_inputs
    add constraint production_inputs_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.production_outputs
    add constraint production_outputs_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.order_items
    add constraint order_items_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.shipment_lines
    add constraint shipment_lines_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.sales_return_lines
    add constraint sales_return_lines_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.stocktake_lines
    add constraint stocktake_lines_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


do $$ begin
  alter table public.recipe_ingredients
    add constraint recipe_ingredients_studio_id_fkey foreign key (studio_id) references public.studios(id);
exception when duplicate_object then null;
end $$;


-- ========== Drop existing public policies ==========

do $$
declare pol record;
begin
  for pol in
    select policyname, tablename from pg_policies where schemaname = 'public'
  loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;


alter table public.studios enable row level security;
alter table public.studio_members enable row level security;
alter table public.studio_invites enable row level security;


-- studios
create policy studios_select on public.studios for select to authenticated
  using (private.is_studio_member(id));
create policy studios_insert on public.studios for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy studios_update on public.studios for update to authenticated
  using (private.has_studio_role(id, ARRAY['owner']::text[]))
  with check (private.has_studio_role(id, ARRAY['owner']::text[]));
create policy studios_delete on public.studios for delete to authenticated
  using (private.has_studio_role(id, ARRAY['owner']::text[]));

-- studio_members
create policy studio_members_select on public.studio_members for select to authenticated
  using (private.is_studio_member(studio_id));
create policy studio_members_insert on public.studio_members for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager']::text[])
    or (user_id = (select auth.uid()) and role = 'owner'));
create policy studio_members_update on public.studio_members for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager']::text[]));
create policy studio_members_delete on public.studio_members for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager']::text[]));

-- studio_invites
create policy studio_invites_select on public.studio_invites for select to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager']::text[])
    or lower(email) = lower(coalesce(private.current_user_email(), '')));
create policy studio_invites_insert on public.studio_invites for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager']::text[]));
create policy studio_invites_update on public.studio_invites for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager']::text[])
    or lower(email) = lower(coalesce(private.current_user_email(), '')))
  with check (true);
create policy studio_invites_delete on public.studio_invites for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager']::text[]));


-- profiles (self)
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));


create policy audit_logs_select on public.audit_logs for select to authenticated
  using (private.is_studio_member(studio_id));
create policy audit_logs_insert on public.audit_logs for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy cost_entries_select on public.cost_entries for select to authenticated
  using (private.is_studio_member(studio_id));
create policy cost_entries_insert on public.cost_entries for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cost_entries_update on public.cost_entries for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cost_entries_delete on public.cost_entries for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy cupping_sessions_select on public.cupping_sessions for select to authenticated
  using (private.is_studio_member(studio_id));
create policy cupping_sessions_insert on public.cupping_sessions for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_sessions_update on public.cupping_sessions for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_sessions_delete on public.cupping_sessions for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy cupping_templates_select on public.cupping_templates for select to authenticated
  using (private.is_studio_member(studio_id));
create policy cupping_templates_insert on public.cupping_templates for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_templates_update on public.cupping_templates for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_templates_delete on public.cupping_templates for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy curve_analysis_runs_select on public.curve_analysis_runs for select to authenticated
  using (private.is_studio_member(studio_id));
create policy curve_analysis_runs_insert on public.curve_analysis_runs for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy curve_analysis_runs_update on public.curve_analysis_runs for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy curve_analysis_runs_delete on public.curve_analysis_runs for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy customers_select on public.customers for select to authenticated
  using (private.is_studio_member(studio_id));
create policy customers_insert on public.customers for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy customers_update on public.customers for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy customers_delete on public.customers for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy finished_lot_movements_select on public.finished_lot_movements for select to authenticated
  using (private.is_studio_member(studio_id));
create policy finished_lot_movements_insert on public.finished_lot_movements for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy finished_lot_reservations_select on public.finished_lot_reservations for select to authenticated
  using (private.is_studio_member(studio_id));
create policy finished_lot_reservations_insert on public.finished_lot_reservations for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy finished_lot_reservations_update on public.finished_lot_reservations for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy finished_lot_reservations_delete on public.finished_lot_reservations for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy finished_lots_select on public.finished_lots for select to authenticated
  using (private.is_studio_member(studio_id));
create policy finished_lots_insert on public.finished_lots for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy finished_lots_update on public.finished_lots for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy finished_lots_delete on public.finished_lots for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy green_bean_lots_select on public.green_bean_lots for select to authenticated
  using (private.is_studio_member(studio_id));
create policy green_bean_lots_insert on public.green_bean_lots for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy green_bean_lots_update on public.green_bean_lots for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy green_bean_lots_delete on public.green_bean_lots for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy green_bean_profiles_select on public.green_bean_profiles for select to authenticated
  using (private.is_studio_member(studio_id));
create policy green_bean_profiles_insert on public.green_bean_profiles for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy green_bean_profiles_update on public.green_bean_profiles for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy green_bean_profiles_delete on public.green_bean_profiles for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy inventory_balances_select on public.inventory_balances for select to authenticated
  using (private.is_studio_member(studio_id));
create policy inventory_balances_insert on public.inventory_balances for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy inventory_balances_update on public.inventory_balances for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy inventory_balances_delete on public.inventory_balances for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy inventory_documents_select on public.inventory_documents for select to authenticated
  using (private.is_studio_member(studio_id));
create policy inventory_documents_insert on public.inventory_documents for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy inventory_documents_update on public.inventory_documents for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy inventory_documents_delete on public.inventory_documents for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy inventory_movements_select on public.inventory_movements for select to authenticated
  using (private.is_studio_member(studio_id));
create policy inventory_movements_insert on public.inventory_movements for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy locations_select on public.locations for select to authenticated
  using (private.is_studio_member(studio_id));
create policy locations_insert on public.locations for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy locations_update on public.locations for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy locations_delete on public.locations for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy orders_select on public.orders for select to authenticated
  using (private.is_studio_member(studio_id));
create policy orders_insert on public.orders for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy orders_update on public.orders for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy orders_delete on public.orders for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy packaging_boms_select on public.packaging_boms for select to authenticated
  using (private.is_studio_member(studio_id));
create policy packaging_boms_insert on public.packaging_boms for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy packaging_boms_update on public.packaging_boms for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy packaging_boms_delete on public.packaging_boms for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy packaging_materials_select on public.packaging_materials for select to authenticated
  using (private.is_studio_member(studio_id));
create policy packaging_materials_insert on public.packaging_materials for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy packaging_materials_update on public.packaging_materials for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy packaging_materials_delete on public.packaging_materials for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy production_runs_select on public.production_runs for select to authenticated
  using (private.is_studio_member(studio_id));
create policy production_runs_insert on public.production_runs for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy production_runs_update on public.production_runs for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy production_runs_delete on public.production_runs for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy products_select on public.products for select to authenticated
  using (private.is_studio_member(studio_id));
create policy products_insert on public.products for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy products_update on public.products for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy products_delete on public.products for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy recipes_select on public.recipes for select to authenticated
  using (private.is_studio_member(studio_id));
create policy recipes_insert on public.recipes for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy recipes_update on public.recipes for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy recipes_delete on public.recipes for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy roast_batches_select on public.roast_batches for select to authenticated
  using (private.is_studio_member(studio_id));
create policy roast_batches_insert on public.roast_batches for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_batches_update on public.roast_batches for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_batches_delete on public.roast_batches for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy roast_experiments_select on public.roast_experiments for select to authenticated
  using (private.is_studio_member(studio_id));
create policy roast_experiments_insert on public.roast_experiments for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_experiments_update on public.roast_experiments for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_experiments_delete on public.roast_experiments for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy roast_files_select on public.roast_files for select to authenticated
  using (private.is_studio_member(studio_id));
create policy roast_files_insert on public.roast_files for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_files_update on public.roast_files for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_files_delete on public.roast_files for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy roasted_lots_select on public.roasted_lots for select to authenticated
  using (private.is_studio_member(studio_id));
create policy roasted_lots_insert on public.roasted_lots for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roasted_lots_update on public.roasted_lots for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roasted_lots_delete on public.roasted_lots for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy roaster_machines_select on public.roaster_machines for select to authenticated
  using (private.is_studio_member(studio_id));
create policy roaster_machines_insert on public.roaster_machines for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roaster_machines_update on public.roaster_machines for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roaster_machines_delete on public.roaster_machines for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy sales_returns_select on public.sales_returns for select to authenticated
  using (private.is_studio_member(studio_id));
create policy sales_returns_insert on public.sales_returns for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy sales_returns_update on public.sales_returns for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy sales_returns_delete on public.sales_returns for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy shipments_select on public.shipments for select to authenticated
  using (private.is_studio_member(studio_id));
create policy shipments_insert on public.shipments for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy shipments_update on public.shipments for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy shipments_delete on public.shipments for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy skus_select on public.skus for select to authenticated
  using (private.is_studio_member(studio_id));
create policy skus_insert on public.skus for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy skus_update on public.skus for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy skus_delete on public.skus for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy stocktakes_select on public.stocktakes for select to authenticated
  using (private.is_studio_member(studio_id));
create policy stocktakes_insert on public.stocktakes for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy stocktakes_update on public.stocktakes for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy stocktakes_delete on public.stocktakes for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy suggestion_runs_select on public.suggestion_runs for select to authenticated
  using (private.is_studio_member(studio_id));
create policy suggestion_runs_insert on public.suggestion_runs for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy suggestion_runs_update on public.suggestion_runs for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy suggestion_runs_delete on public.suggestion_runs for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy suppliers_select on public.suppliers for select to authenticated
  using (private.is_studio_member(studio_id));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy suppliers_update on public.suppliers for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy suppliers_delete on public.suppliers for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy inventory_document_lines_select on public.inventory_document_lines for select to authenticated
  using (private.is_studio_member(studio_id));
create policy inventory_document_lines_insert on public.inventory_document_lines for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy inventory_document_lines_update on public.inventory_document_lines for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy inventory_document_lines_delete on public.inventory_document_lines for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy roast_batch_inputs_select on public.roast_batch_inputs for select to authenticated
  using (private.is_studio_member(studio_id));
create policy roast_batch_inputs_insert on public.roast_batch_inputs for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_batch_inputs_update on public.roast_batch_inputs for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_batch_inputs_delete on public.roast_batch_inputs for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy roast_batch_events_select on public.roast_batch_events for select to authenticated
  using (private.is_studio_member(studio_id));
create policy roast_batch_events_insert on public.roast_batch_events for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_batch_events_update on public.roast_batch_events for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy roast_batch_events_delete on public.roast_batch_events for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy cupping_template_versions_select on public.cupping_template_versions for select to authenticated
  using (private.is_studio_member(studio_id));
create policy cupping_template_versions_insert on public.cupping_template_versions for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_template_versions_update on public.cupping_template_versions for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_template_versions_delete on public.cupping_template_versions for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy cupping_scores_select on public.cupping_scores for select to authenticated
  using (private.is_studio_member(studio_id));
create policy cupping_scores_insert on public.cupping_scores for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_scores_update on public.cupping_scores for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_scores_delete on public.cupping_scores for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy cupping_observations_select on public.cupping_observations for select to authenticated
  using (private.is_studio_member(studio_id));
create policy cupping_observations_insert on public.cupping_observations for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_observations_update on public.cupping_observations for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy cupping_observations_delete on public.cupping_observations for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy experiment_variables_select on public.experiment_variables for select to authenticated
  using (private.is_studio_member(studio_id));
create policy experiment_variables_insert on public.experiment_variables for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy experiment_variables_update on public.experiment_variables for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy experiment_variables_delete on public.experiment_variables for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy experiment_results_select on public.experiment_results for select to authenticated
  using (private.is_studio_member(studio_id));
create policy experiment_results_insert on public.experiment_results for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy experiment_results_update on public.experiment_results for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy experiment_results_delete on public.experiment_results for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


-- packaging BOM quantities are recipe-adjacent secrets: viewer cannot SELECT
create policy packaging_bom_lines_select on public.packaging_bom_lines for select to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy packaging_bom_lines_insert on public.packaging_bom_lines for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy packaging_bom_lines_update on public.packaging_bom_lines for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy packaging_bom_lines_delete on public.packaging_bom_lines for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy production_inputs_select on public.production_inputs for select to authenticated
  using (private.is_studio_member(studio_id));
create policy production_inputs_insert on public.production_inputs for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy production_inputs_update on public.production_inputs for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy production_inputs_delete on public.production_inputs for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy production_outputs_select on public.production_outputs for select to authenticated
  using (private.is_studio_member(studio_id));
create policy production_outputs_insert on public.production_outputs for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy production_outputs_update on public.production_outputs for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy production_outputs_delete on public.production_outputs for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy order_items_select on public.order_items for select to authenticated
  using (private.is_studio_member(studio_id));
create policy order_items_insert on public.order_items for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy order_items_update on public.order_items for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy order_items_delete on public.order_items for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy shipment_lines_select on public.shipment_lines for select to authenticated
  using (private.is_studio_member(studio_id));
create policy shipment_lines_insert on public.shipment_lines for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy shipment_lines_update on public.shipment_lines for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy shipment_lines_delete on public.shipment_lines for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy sales_return_lines_select on public.sales_return_lines for select to authenticated
  using (private.is_studio_member(studio_id));
create policy sales_return_lines_insert on public.sales_return_lines for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy sales_return_lines_update on public.sales_return_lines for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy sales_return_lines_delete on public.sales_return_lines for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy stocktake_lines_select on public.stocktake_lines for select to authenticated
  using (private.is_studio_member(studio_id));
create policy stocktake_lines_insert on public.stocktake_lines for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy stocktake_lines_update on public.stocktake_lines for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy stocktake_lines_delete on public.stocktake_lines for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy recipe_versions_select on public.recipe_versions for select to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy recipe_versions_insert on public.recipe_versions for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy recipe_versions_update on public.recipe_versions for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy recipe_versions_delete on public.recipe_versions for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


create policy recipe_ingredients_select on public.recipe_ingredients for select to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy recipe_ingredients_insert on public.recipe_ingredients for insert to authenticated
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy recipe_ingredients_update on public.recipe_ingredients for update to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]))
  with check (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));
create policy recipe_ingredients_delete on public.recipe_ingredients for delete to authenticated
  using (private.has_studio_role(studio_id, ARRAY['owner','manager','roaster']::text[]));


-- New users: profile + default location + default studio + owner membership
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
  sname text;
begin
  sname := coalesce(
    nullif(trim(new.raw_user_meta_data->>'studio_name'), ''),
    '三兄弟工作室'
  );

  insert into public.profiles (id, display_name, studio_name, created_at, updated_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    sname,
    now(),
    now()
  )
  on conflict (id) do nothing;

  insert into public.studios (id, name, created_by)
  values (gen_random_uuid(), sname, new.id)
  returning id into sid;

  insert into public.studio_members (studio_id, user_id, role, status)
  values (sid, new.id, 'owner', 'active')
  on conflict (studio_id, user_id) do nothing;

  -- locations.id is text in this schema
  insert into public.locations (id, owner_id, studio_id, code, name, is_default, created_at)
  values (gen_random_uuid()::text, new.id, sid, 'MAIN', '主仓', true, now())
  on conflict (owner_id, code) do nothing;

  return new;
end;
$$;

