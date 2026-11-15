-- Supabase Auth + RLS（单租户工作室：authenticated 且 owner_id = (select auth.uid())）
-- 禁止依赖 user_metadata 授权；inventory_movements 只追加。
-- 视图 security_invoker = true；SECURITY DEFINER 仅放在非暴露 schema `private`。

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;
revoke all on schema private from authenticated;

-- ========== 工作室档案 ==========
create table if not exists profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  studio_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 新用户引导：SECURITY DEFINER 放在 private（不暴露给 PostgREST）
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, studio_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    '三兄弟工作室'
  )
  on conflict (id) do nothing;

  insert into public.locations (id, owner_id, code, name, is_default, created_at)
  values (gen_random_uuid()::text, new.id, 'MAIN', '主仓', true, now())
  on conflict (owner_id, code) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public;
revoke all on function private.handle_new_user() from anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ========== inventory_movements 只追加（security invoker，public）==========
create or replace function public.deny_inventory_movement_mutation()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  raise exception 'inventory_movements 只允许追加，禁止 UPDATE/DELETE';
end;
$$;

drop trigger if exists inventory_movements_no_update on public.inventory_movements;
create trigger inventory_movements_no_update
  before update on public.inventory_movements
  for each row execute function public.deny_inventory_movement_mutation();

drop trigger if exists inventory_movements_no_delete on public.inventory_movements;
create trigger inventory_movements_no_delete
  before delete on public.inventory_movements
  for each row execute function public.deny_inventory_movement_mutation();

create or replace function public.deny_finished_lot_movement_mutation()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  raise exception 'finished_lot_movements 只允许追加，禁止 UPDATE/DELETE';
end;
$$;

drop trigger if exists finished_lot_movements_no_update on public.finished_lot_movements;
create trigger finished_lot_movements_no_update
  before update on public.finished_lot_movements
  for each row execute function public.deny_finished_lot_movement_mutation();

drop trigger if exists finished_lot_movements_no_delete on public.finished_lot_movements;
create trigger finished_lot_movements_no_delete
  before delete on public.finished_lot_movements
  for each row execute function public.deny_finished_lot_movement_mutation();

-- ========== 辅助：owner 判定（security invoker）==========
create or replace function public.is_owner(p_owner uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select p_owner is not null and p_owner = (select auth.uid());
$$;

revoke all on function public.is_owner(uuid) from public;
grant execute on function public.is_owner(uuid) to authenticated;

-- 不向 anon 开放业务表
do $$
declare
  r record;
begin
  for r in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('revoke all on table public.%I from anon', r.tablename);
    execute format(
      'grant select, insert, update, delete on table public.%I to authenticated',
      r.tablename
    );
  end loop;
end $$;

-- 对带 owner_id 的表启用 RLS（UPDATE 必须配 SELECT）
do $$
declare
  t text;
  tables text[] := array[
    'profiles',
    'suppliers',
    'locations',
    'green_bean_profiles',
    'green_bean_lots',
    'inventory_documents',
    'inventory_balances',
    'audit_logs',
    'roaster_machines',
    'roast_batches',
    'roasted_lots',
    'roast_files',
    'curve_analysis_runs',
    'cupping_templates',
    'cupping_sessions',
    'roast_experiments',
    'products',
    'skus',
    'recipes',
    'packaging_boms',
    'packaging_materials',
    'finished_lots',
    'production_runs',
    'cost_entries',
    'customers',
    'orders',
    'finished_lot_reservations',
    'shipments',
    'sales_returns',
    'stocktakes',
    'suggestion_runs'
  ];
begin
  foreach t in array tables loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_own', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);

    if t = 'profiles' then
      execute format(
        'create policy %I on public.%I for select to authenticated using (id = (select auth.uid()))',
        t || '_select_own', t
      );
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (id = (select auth.uid()))',
        t || '_insert_own', t
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()))',
        t || '_update_own', t
      );
    else
      execute format(
        'create policy %I on public.%I for select to authenticated using (owner_id = (select auth.uid()))',
        t || '_select_own', t
      );
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))',
        t || '_insert_own', t
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))',
        t || '_update_own', t
      );
      execute format(
        'create policy %I on public.%I for delete to authenticated using (owner_id = (select auth.uid()))',
        t || '_delete_own', t
      );
    end if;
  end loop;
end $$;

-- inventory_movements：仅 select + insert
alter table public.inventory_movements enable row level security;
alter table public.inventory_movements force row level security;
drop policy if exists inventory_movements_select_own on public.inventory_movements;
drop policy if exists inventory_movements_insert_own on public.inventory_movements;
drop policy if exists inventory_movements_update_own on public.inventory_movements;
drop policy if exists inventory_movements_delete_own on public.inventory_movements;
create policy inventory_movements_select_own on public.inventory_movements
  for select to authenticated using (owner_id = (select auth.uid()));
create policy inventory_movements_insert_own on public.inventory_movements
  for insert to authenticated with check (owner_id = (select auth.uid()));

alter table public.finished_lot_movements enable row level security;
alter table public.finished_lot_movements force row level security;
drop policy if exists finished_lot_movements_select_own on public.finished_lot_movements;
drop policy if exists finished_lot_movements_insert_own on public.finished_lot_movements;
drop policy if exists finished_lot_movements_update_own on public.finished_lot_movements;
drop policy if exists finished_lot_movements_delete_own on public.finished_lot_movements;
create policy finished_lot_movements_select_own on public.finished_lot_movements
  for select to authenticated using (owner_id = (select auth.uid()));
create policy finished_lot_movements_insert_own on public.finished_lot_movements
  for insert to authenticated with check (owner_id = (select auth.uid()));

-- ========== 子表：经父表 owner 判定 ==========
alter table public.inventory_document_lines enable row level security;
alter table public.inventory_document_lines force row level security;
drop policy if exists inv_doc_lines_select on public.inventory_document_lines;
drop policy if exists inv_doc_lines_insert on public.inventory_document_lines;
drop policy if exists inv_doc_lines_update on public.inventory_document_lines;
drop policy if exists inv_doc_lines_delete on public.inventory_document_lines;
create policy inv_doc_lines_select on public.inventory_document_lines for select to authenticated
  using (exists (select 1 from inventory_documents d where d.id = document_id and d.owner_id = (select auth.uid())));
create policy inv_doc_lines_insert on public.inventory_document_lines for insert to authenticated
  with check (exists (select 1 from inventory_documents d where d.id = document_id and d.owner_id = (select auth.uid())));
create policy inv_doc_lines_update on public.inventory_document_lines for update to authenticated
  using (exists (select 1 from inventory_documents d where d.id = document_id and d.owner_id = (select auth.uid())))
  with check (exists (select 1 from inventory_documents d where d.id = document_id and d.owner_id = (select auth.uid())));
create policy inv_doc_lines_delete on public.inventory_document_lines for delete to authenticated
  using (exists (select 1 from inventory_documents d where d.id = document_id and d.owner_id = (select auth.uid())));

alter table public.roast_batch_inputs enable row level security;
alter table public.roast_batch_inputs force row level security;
drop policy if exists roast_inputs_select on public.roast_batch_inputs;
drop policy if exists roast_inputs_insert on public.roast_batch_inputs;
drop policy if exists roast_inputs_update on public.roast_batch_inputs;
drop policy if exists roast_inputs_delete on public.roast_batch_inputs;
drop policy if exists roast_inputs_all on public.roast_batch_inputs;
create policy roast_inputs_select on public.roast_batch_inputs for select to authenticated
  using (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())));
create policy roast_inputs_insert on public.roast_batch_inputs for insert to authenticated
  with check (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())));
create policy roast_inputs_update on public.roast_batch_inputs for update to authenticated
  using (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())));
create policy roast_inputs_delete on public.roast_batch_inputs for delete to authenticated
  using (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())));

alter table public.roast_batch_events enable row level security;
alter table public.roast_batch_events force row level security;
drop policy if exists roast_events_select on public.roast_batch_events;
drop policy if exists roast_events_insert on public.roast_batch_events;
drop policy if exists roast_events_update on public.roast_batch_events;
drop policy if exists roast_events_delete on public.roast_batch_events;
create policy roast_events_select on public.roast_batch_events for select to authenticated
  using (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())));
create policy roast_events_insert on public.roast_batch_events for insert to authenticated
  with check (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())));
create policy roast_events_update on public.roast_batch_events for update to authenticated
  using (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())));
create policy roast_events_delete on public.roast_batch_events for delete to authenticated
  using (exists (select 1 from roast_batches b where b.id = roast_batch_id and b.owner_id = (select auth.uid())));

alter table public.cupping_template_versions enable row level security;
alter table public.cupping_template_versions force row level security;
drop policy if exists cupping_tv_select on public.cupping_template_versions;
drop policy if exists cupping_tv_insert on public.cupping_template_versions;
drop policy if exists cupping_tv_update on public.cupping_template_versions;
drop policy if exists cupping_tv_delete on public.cupping_template_versions;
create policy cupping_tv_select on public.cupping_template_versions for select to authenticated
  using (exists (select 1 from cupping_templates t where t.id = template_id and t.owner_id = (select auth.uid())));
create policy cupping_tv_insert on public.cupping_template_versions for insert to authenticated
  with check (exists (select 1 from cupping_templates t where t.id = template_id and t.owner_id = (select auth.uid())));
create policy cupping_tv_update on public.cupping_template_versions for update to authenticated
  using (exists (select 1 from cupping_templates t where t.id = template_id and t.owner_id = (select auth.uid())))
  with check (exists (select 1 from cupping_templates t where t.id = template_id and t.owner_id = (select auth.uid())));
create policy cupping_tv_delete on public.cupping_template_versions for delete to authenticated
  using (exists (select 1 from cupping_templates t where t.id = template_id and t.owner_id = (select auth.uid())));

alter table public.cupping_scores enable row level security;
alter table public.cupping_scores force row level security;
drop policy if exists cupping_scores_select on public.cupping_scores;
drop policy if exists cupping_scores_insert on public.cupping_scores;
drop policy if exists cupping_scores_update on public.cupping_scores;
drop policy if exists cupping_scores_delete on public.cupping_scores;
create policy cupping_scores_select on public.cupping_scores for select to authenticated
  using (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())));
create policy cupping_scores_insert on public.cupping_scores for insert to authenticated
  with check (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())));
create policy cupping_scores_update on public.cupping_scores for update to authenticated
  using (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())))
  with check (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())));
create policy cupping_scores_delete on public.cupping_scores for delete to authenticated
  using (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())));

alter table public.cupping_observations enable row level security;
alter table public.cupping_observations force row level security;
drop policy if exists cupping_obs_select on public.cupping_observations;
drop policy if exists cupping_obs_insert on public.cupping_observations;
drop policy if exists cupping_obs_update on public.cupping_observations;
drop policy if exists cupping_obs_delete on public.cupping_observations;
create policy cupping_obs_select on public.cupping_observations for select to authenticated
  using (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())));
create policy cupping_obs_insert on public.cupping_observations for insert to authenticated
  with check (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())));
create policy cupping_obs_update on public.cupping_observations for update to authenticated
  using (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())))
  with check (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())));
create policy cupping_obs_delete on public.cupping_observations for delete to authenticated
  using (exists (select 1 from cupping_sessions s where s.id = session_id and s.owner_id = (select auth.uid())));

alter table public.experiment_variables enable row level security;
alter table public.experiment_variables force row level security;
drop policy if exists exp_vars_select on public.experiment_variables;
drop policy if exists exp_vars_insert on public.experiment_variables;
drop policy if exists exp_vars_update on public.experiment_variables;
drop policy if exists exp_vars_delete on public.experiment_variables;
create policy exp_vars_select on public.experiment_variables for select to authenticated
  using (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())));
create policy exp_vars_insert on public.experiment_variables for insert to authenticated
  with check (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())));
create policy exp_vars_update on public.experiment_variables for update to authenticated
  using (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())))
  with check (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())));
create policy exp_vars_delete on public.experiment_variables for delete to authenticated
  using (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())));

alter table public.experiment_results enable row level security;
alter table public.experiment_results force row level security;
drop policy if exists exp_res_select on public.experiment_results;
drop policy if exists exp_res_insert on public.experiment_results;
drop policy if exists exp_res_update on public.experiment_results;
drop policy if exists exp_res_delete on public.experiment_results;
create policy exp_res_select on public.experiment_results for select to authenticated
  using (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())));
create policy exp_res_insert on public.experiment_results for insert to authenticated
  with check (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())));
create policy exp_res_update on public.experiment_results for update to authenticated
  using (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())))
  with check (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())));
create policy exp_res_delete on public.experiment_results for delete to authenticated
  using (exists (select 1 from roast_experiments e where e.id = experiment_id and e.owner_id = (select auth.uid())));

alter table public.recipe_versions enable row level security;
alter table public.recipe_versions force row level security;
drop policy if exists recipe_ver_select on public.recipe_versions;
drop policy if exists recipe_ver_insert on public.recipe_versions;
drop policy if exists recipe_ver_update on public.recipe_versions;
drop policy if exists recipe_ver_delete on public.recipe_versions;
create policy recipe_ver_select on public.recipe_versions for select to authenticated
  using (exists (select 1 from recipes r where r.id = recipe_id and r.owner_id = (select auth.uid())));
create policy recipe_ver_insert on public.recipe_versions for insert to authenticated
  with check (exists (select 1 from recipes r where r.id = recipe_id and r.owner_id = (select auth.uid())));
create policy recipe_ver_update on public.recipe_versions for update to authenticated
  using (exists (select 1 from recipes r where r.id = recipe_id and r.owner_id = (select auth.uid())))
  with check (exists (select 1 from recipes r where r.id = recipe_id and r.owner_id = (select auth.uid())));
create policy recipe_ver_delete on public.recipe_versions for delete to authenticated
  using (exists (select 1 from recipes r where r.id = recipe_id and r.owner_id = (select auth.uid())));

alter table public.recipe_ingredients enable row level security;
alter table public.recipe_ingredients force row level security;
drop policy if exists recipe_ing_select on public.recipe_ingredients;
drop policy if exists recipe_ing_insert on public.recipe_ingredients;
drop policy if exists recipe_ing_update on public.recipe_ingredients;
drop policy if exists recipe_ing_delete on public.recipe_ingredients;
create policy recipe_ing_select on public.recipe_ingredients for select to authenticated
  using (exists (
    select 1 from recipe_versions v
    join recipes r on r.id = v.recipe_id
    where v.id = recipe_version_id and r.owner_id = (select auth.uid())
  ));
create policy recipe_ing_insert on public.recipe_ingredients for insert to authenticated
  with check (exists (
    select 1 from recipe_versions v
    join recipes r on r.id = v.recipe_id
    where v.id = recipe_version_id and r.owner_id = (select auth.uid())
  ));
create policy recipe_ing_update on public.recipe_ingredients for update to authenticated
  using (exists (
    select 1 from recipe_versions v
    join recipes r on r.id = v.recipe_id
    where v.id = recipe_version_id and r.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from recipe_versions v
    join recipes r on r.id = v.recipe_id
    where v.id = recipe_version_id and r.owner_id = (select auth.uid())
  ));
create policy recipe_ing_delete on public.recipe_ingredients for delete to authenticated
  using (exists (
    select 1 from recipe_versions v
    join recipes r on r.id = v.recipe_id
    where v.id = recipe_version_id and r.owner_id = (select auth.uid())
  ));

alter table public.packaging_bom_lines enable row level security;
alter table public.packaging_bom_lines force row level security;
drop policy if exists bom_lines_select on public.packaging_bom_lines;
drop policy if exists bom_lines_insert on public.packaging_bom_lines;
drop policy if exists bom_lines_update on public.packaging_bom_lines;
drop policy if exists bom_lines_delete on public.packaging_bom_lines;
create policy bom_lines_select on public.packaging_bom_lines for select to authenticated
  using (exists (select 1 from packaging_boms b where b.id = packaging_bom_id and b.owner_id = (select auth.uid())));
create policy bom_lines_insert on public.packaging_bom_lines for insert to authenticated
  with check (exists (select 1 from packaging_boms b where b.id = packaging_bom_id and b.owner_id = (select auth.uid())));
create policy bom_lines_update on public.packaging_bom_lines for update to authenticated
  using (exists (select 1 from packaging_boms b where b.id = packaging_bom_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from packaging_boms b where b.id = packaging_bom_id and b.owner_id = (select auth.uid())));
create policy bom_lines_delete on public.packaging_bom_lines for delete to authenticated
  using (exists (select 1 from packaging_boms b where b.id = packaging_bom_id and b.owner_id = (select auth.uid())));

alter table public.production_inputs enable row level security;
alter table public.production_inputs force row level security;
drop policy if exists prod_in_select on public.production_inputs;
drop policy if exists prod_in_insert on public.production_inputs;
drop policy if exists prod_in_update on public.production_inputs;
drop policy if exists prod_in_delete on public.production_inputs;
create policy prod_in_select on public.production_inputs for select to authenticated
  using (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())));
create policy prod_in_insert on public.production_inputs for insert to authenticated
  with check (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())));
create policy prod_in_update on public.production_inputs for update to authenticated
  using (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())))
  with check (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())));
create policy prod_in_delete on public.production_inputs for delete to authenticated
  using (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())));

alter table public.production_outputs enable row level security;
alter table public.production_outputs force row level security;
drop policy if exists prod_out_select on public.production_outputs;
drop policy if exists prod_out_insert on public.production_outputs;
drop policy if exists prod_out_update on public.production_outputs;
drop policy if exists prod_out_delete on public.production_outputs;
create policy prod_out_select on public.production_outputs for select to authenticated
  using (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())));
create policy prod_out_insert on public.production_outputs for insert to authenticated
  with check (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())));
create policy prod_out_update on public.production_outputs for update to authenticated
  using (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())))
  with check (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())));
create policy prod_out_delete on public.production_outputs for delete to authenticated
  using (exists (select 1 from production_runs r where r.id = production_run_id and r.owner_id = (select auth.uid())));

alter table public.order_items enable row level security;
alter table public.order_items force row level security;
drop policy if exists order_items_select on public.order_items;
drop policy if exists order_items_insert on public.order_items;
drop policy if exists order_items_update on public.order_items;
drop policy if exists order_items_delete on public.order_items;
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from orders o where o.id = order_id and o.owner_id = (select auth.uid())));
create policy order_items_insert on public.order_items for insert to authenticated
  with check (exists (select 1 from orders o where o.id = order_id and o.owner_id = (select auth.uid())));
create policy order_items_update on public.order_items for update to authenticated
  using (exists (select 1 from orders o where o.id = order_id and o.owner_id = (select auth.uid())))
  with check (exists (select 1 from orders o where o.id = order_id and o.owner_id = (select auth.uid())));
create policy order_items_delete on public.order_items for delete to authenticated
  using (exists (select 1 from orders o where o.id = order_id and o.owner_id = (select auth.uid())));

alter table public.shipment_lines enable row level security;
alter table public.shipment_lines force row level security;
drop policy if exists shipment_lines_select on public.shipment_lines;
drop policy if exists shipment_lines_insert on public.shipment_lines;
drop policy if exists shipment_lines_update on public.shipment_lines;
drop policy if exists shipment_lines_delete on public.shipment_lines;
create policy shipment_lines_select on public.shipment_lines for select to authenticated
  using (exists (select 1 from shipments s where s.id = shipment_id and s.owner_id = (select auth.uid())));
create policy shipment_lines_insert on public.shipment_lines for insert to authenticated
  with check (exists (select 1 from shipments s where s.id = shipment_id and s.owner_id = (select auth.uid())));
create policy shipment_lines_update on public.shipment_lines for update to authenticated
  using (exists (select 1 from shipments s where s.id = shipment_id and s.owner_id = (select auth.uid())))
  with check (exists (select 1 from shipments s where s.id = shipment_id and s.owner_id = (select auth.uid())));
create policy shipment_lines_delete on public.shipment_lines for delete to authenticated
  using (exists (select 1 from shipments s where s.id = shipment_id and s.owner_id = (select auth.uid())));

alter table public.sales_return_lines enable row level security;
alter table public.sales_return_lines force row level security;
drop policy if exists return_lines_select on public.sales_return_lines;
drop policy if exists return_lines_insert on public.sales_return_lines;
drop policy if exists return_lines_update on public.sales_return_lines;
drop policy if exists return_lines_delete on public.sales_return_lines;
create policy return_lines_select on public.sales_return_lines for select to authenticated
  using (exists (select 1 from sales_returns r where r.id = return_id and r.owner_id = (select auth.uid())));
create policy return_lines_insert on public.sales_return_lines for insert to authenticated
  with check (exists (select 1 from sales_returns r where r.id = return_id and r.owner_id = (select auth.uid())));
create policy return_lines_update on public.sales_return_lines for update to authenticated
  using (exists (select 1 from sales_returns r where r.id = return_id and r.owner_id = (select auth.uid())))
  with check (exists (select 1 from sales_returns r where r.id = return_id and r.owner_id = (select auth.uid())));
create policy return_lines_delete on public.sales_return_lines for delete to authenticated
  using (exists (select 1 from sales_returns r where r.id = return_id and r.owner_id = (select auth.uid())));

alter table public.stocktake_lines enable row level security;
alter table public.stocktake_lines force row level security;
drop policy if exists stocktake_lines_select on public.stocktake_lines;
drop policy if exists stocktake_lines_insert on public.stocktake_lines;
drop policy if exists stocktake_lines_update on public.stocktake_lines;
drop policy if exists stocktake_lines_delete on public.stocktake_lines;
create policy stocktake_lines_select on public.stocktake_lines for select to authenticated
  using (exists (select 1 from stocktakes s where s.id = stocktake_id and s.owner_id = (select auth.uid())));
create policy stocktake_lines_insert on public.stocktake_lines for insert to authenticated
  with check (exists (select 1 from stocktakes s where s.id = stocktake_id and s.owner_id = (select auth.uid())));
create policy stocktake_lines_update on public.stocktake_lines for update to authenticated
  using (exists (select 1 from stocktakes s where s.id = stocktake_id and s.owner_id = (select auth.uid())))
  with check (exists (select 1 from stocktakes s where s.id = stocktake_id and s.owner_id = (select auth.uid())));
create policy stocktake_lines_delete on public.stocktake_lines for delete to authenticated
  using (exists (select 1 from stocktakes s where s.id = stocktake_id and s.owner_id = (select auth.uid())));

-- 余额只读投影视图（security_invoker，跟随调用者 RLS）
create or replace view public.v_inventory_balance_snapshot
with (security_invoker = true)
as
select
  b.id,
  b.owner_id,
  b.green_bean_lot_id,
  b.location_id,
  b.on_hand_grams,
  b.released_qty,
  b.pending_qty,
  b.quarantined_qty,
  b.rejected_qty,
  b.reserved_qty,
  b.updated_at
from public.inventory_balances b;

grant select on public.v_inventory_balance_snapshot to authenticated;
revoke all on public.v_inventory_balance_snapshot from anon;
