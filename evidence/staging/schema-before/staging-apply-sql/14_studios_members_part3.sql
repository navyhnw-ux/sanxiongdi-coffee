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

