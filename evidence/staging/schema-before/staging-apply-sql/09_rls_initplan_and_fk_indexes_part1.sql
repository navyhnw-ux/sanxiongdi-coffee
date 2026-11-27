-- RLS initplan + FK indexes
-- 1) Rebuild all public RLS policies: auth.uid() -> (select auth.uid())
-- 2) Index unindexed foreign keys (advisor unindexed_foreign_keys) + owner_id gaps
-- Idempotent: drop policy if exists + create; create index if not exists
-- Do not touch public.rls_auto_enable()

-- ========== is_owner helper (initplan-safe) ==========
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

-- ========== Rebuild RLS policies ==========
drop policy if exists audit_logs_delete_own on public.audit_logs;
create policy audit_logs_delete_own on public.audit_logs for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists audit_logs_insert_own on public.audit_logs;
create policy audit_logs_insert_own on public.audit_logs for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists audit_logs_select_own on public.audit_logs;
create policy audit_logs_select_own on public.audit_logs for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists audit_logs_update_own on public.audit_logs;
create policy audit_logs_update_own on public.audit_logs for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists cost_entries_delete_own on public.cost_entries;
create policy cost_entries_delete_own on public.cost_entries for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists cost_entries_insert_own on public.cost_entries;
create policy cost_entries_insert_own on public.cost_entries for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists cost_entries_select_own on public.cost_entries;
create policy cost_entries_select_own on public.cost_entries for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists cost_entries_update_own on public.cost_entries;
create policy cost_entries_update_own on public.cost_entries for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists cupping_obs_delete on public.cupping_observations;
create policy cupping_obs_delete on public.cupping_observations for delete to authenticated using ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_observations.session_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists cupping_obs_insert on public.cupping_observations;
create policy cupping_obs_insert on public.cupping_observations for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_observations.session_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists cupping_obs_select on public.cupping_observations;
create policy cupping_obs_select on public.cupping_observations for select to authenticated using ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_observations.session_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists cupping_obs_update on public.cupping_observations;
create policy cupping_obs_update on public.cupping_observations for update to authenticated using ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_observations.session_id) AND (s.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_observations.session_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists cupping_scores_delete on public.cupping_scores;
create policy cupping_scores_delete on public.cupping_scores for delete to authenticated using ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_scores.session_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists cupping_scores_insert on public.cupping_scores;
create policy cupping_scores_insert on public.cupping_scores for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_scores.session_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists cupping_scores_select on public.cupping_scores;
create policy cupping_scores_select on public.cupping_scores for select to authenticated using ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_scores.session_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists cupping_scores_update on public.cupping_scores;
create policy cupping_scores_update on public.cupping_scores for update to authenticated using ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_scores.session_id) AND (s.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM cupping_sessions s
  WHERE ((s.id = cupping_scores.session_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists cupping_sessions_delete_own on public.cupping_sessions;
create policy cupping_sessions_delete_own on public.cupping_sessions for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists cupping_sessions_insert_own on public.cupping_sessions;
create policy cupping_sessions_insert_own on public.cupping_sessions for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists cupping_sessions_select_own on public.cupping_sessions;
create policy cupping_sessions_select_own on public.cupping_sessions for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists cupping_sessions_update_own on public.cupping_sessions;
create policy cupping_sessions_update_own on public.cupping_sessions for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists cupping_tv_delete on public.cupping_template_versions;
create policy cupping_tv_delete on public.cupping_template_versions for delete to authenticated using ((EXISTS ( SELECT 1
   FROM cupping_templates t
  WHERE ((t.id = cupping_template_versions.template_id) AND (t.owner_id = (select auth.uid()))))));

drop policy if exists cupping_tv_insert on public.cupping_template_versions;
create policy cupping_tv_insert on public.cupping_template_versions for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM cupping_templates t
  WHERE ((t.id = cupping_template_versions.template_id) AND (t.owner_id = (select auth.uid()))))));

drop policy if exists cupping_tv_select on public.cupping_template_versions;
create policy cupping_tv_select on public.cupping_template_versions for select to authenticated using ((EXISTS ( SELECT 1
   FROM cupping_templates t
  WHERE ((t.id = cupping_template_versions.template_id) AND (t.owner_id = (select auth.uid()))))));

drop policy if exists cupping_tv_update on public.cupping_template_versions;
create policy cupping_tv_update on public.cupping_template_versions for update to authenticated using ((EXISTS ( SELECT 1
   FROM cupping_templates t
  WHERE ((t.id = cupping_template_versions.template_id) AND (t.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM cupping_templates t
  WHERE ((t.id = cupping_template_versions.template_id) AND (t.owner_id = (select auth.uid()))))));

drop policy if exists cupping_templates_delete_own on public.cupping_templates;
create policy cupping_templates_delete_own on public.cupping_templates for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists cupping_templates_insert_own on public.cupping_templates;
create policy cupping_templates_insert_own on public.cupping_templates for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists cupping_templates_select_own on public.cupping_templates;
create policy cupping_templates_select_own on public.cupping_templates for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists cupping_templates_update_own on public.cupping_templates;
create policy cupping_templates_update_own on public.cupping_templates for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists curve_analysis_runs_delete_own on public.curve_analysis_runs;
create policy curve_analysis_runs_delete_own on public.curve_analysis_runs for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists curve_analysis_runs_insert_own on public.curve_analysis_runs;
create policy curve_analysis_runs_insert_own on public.curve_analysis_runs for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists curve_analysis_runs_select_own on public.curve_analysis_runs;
create policy curve_analysis_runs_select_own on public.curve_analysis_runs for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists curve_analysis_runs_update_own on public.curve_analysis_runs;
create policy curve_analysis_runs_update_own on public.curve_analysis_runs for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists customers_delete_own on public.customers;
create policy customers_delete_own on public.customers for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists customers_insert_own on public.customers;
create policy customers_insert_own on public.customers for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists customers_select_own on public.customers;
create policy customers_select_own on public.customers for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists customers_update_own on public.customers;
create policy customers_update_own on public.customers for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists exp_res_delete on public.experiment_results;
create policy exp_res_delete on public.experiment_results for delete to authenticated using ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_results.experiment_id) AND (e.owner_id = (select auth.uid()))))));

drop policy if exists exp_res_insert on public.experiment_results;
create policy exp_res_insert on public.experiment_results for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_results.experiment_id) AND (e.owner_id = (select auth.uid()))))));

drop policy if exists exp_res_select on public.experiment_results;
create policy exp_res_select on public.experiment_results for select to authenticated using ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_results.experiment_id) AND (e.owner_id = (select auth.uid()))))));

drop policy if exists exp_res_update on public.experiment_results;
create policy exp_res_update on public.experiment_results for update to authenticated using ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_results.experiment_id) AND (e.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_results.experiment_id) AND (e.owner_id = (select auth.uid()))))));

drop policy if exists exp_vars_delete on public.experiment_variables;
create policy exp_vars_delete on public.experiment_variables for delete to authenticated using ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_variables.experiment_id) AND (e.owner_id = (select auth.uid()))))));

drop policy if exists exp_vars_insert on public.experiment_variables;
create policy exp_vars_insert on public.experiment_variables for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_variables.experiment_id) AND (e.owner_id = (select auth.uid()))))));

drop policy if exists exp_vars_select on public.experiment_variables;
create policy exp_vars_select on public.experiment_variables for select to authenticated using ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_variables.experiment_id) AND (e.owner_id = (select auth.uid()))))));

drop policy if exists exp_vars_update on public.experiment_variables;
create policy exp_vars_update on public.experiment_variables for update to authenticated using ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_variables.experiment_id) AND (e.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM roast_experiments e
  WHERE ((e.id = experiment_variables.experiment_id) AND (e.owner_id = (select auth.uid()))))));

drop policy if exists finished_lot_movements_insert_own on public.finished_lot_movements;
create policy finished_lot_movements_insert_own on public.finished_lot_movements for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists finished_lot_movements_select_own on public.finished_lot_movements;
create policy finished_lot_movements_select_own on public.finished_lot_movements for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists finished_lot_reservations_delete_own on public.finished_lot_reservations;
create policy finished_lot_reservations_delete_own on public.finished_lot_reservations for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists finished_lot_reservations_insert_own on public.finished_lot_reservations;
create policy finished_lot_reservations_insert_own on public.finished_lot_reservations for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists finished_lot_reservations_select_own on public.finished_lot_reservations;
create policy finished_lot_reservations_select_own on public.finished_lot_reservations for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists finished_lot_reservations_update_own on public.finished_lot_reservations;
create policy finished_lot_reservations_update_own on public.finished_lot_reservations for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists finished_lots_delete_own on public.finished_lots;
create policy finished_lots_delete_own on public.finished_lots for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists finished_lots_insert_own on public.finished_lots;
create policy finished_lots_insert_own on public.finished_lots for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists finished_lots_select_own on public.finished_lots;
create policy finished_lots_select_own on public.finished_lots for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists finished_lots_update_own on public.finished_lots;
create policy finished_lots_update_own on public.finished_lots for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists green_bean_lots_delete_own on public.green_bean_lots;
create policy green_bean_lots_delete_own on public.green_bean_lots for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists green_bean_lots_insert_own on public.green_bean_lots;
create policy green_bean_lots_insert_own on public.green_bean_lots for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists green_bean_lots_select_own on public.green_bean_lots;
create policy green_bean_lots_select_own on public.green_bean_lots for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists green_bean_lots_update_own on public.green_bean_lots;
create policy green_bean_lots_update_own on public.green_bean_lots for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists green_bean_profiles_delete_own on public.green_bean_profiles;
create policy green_bean_profiles_delete_own on public.green_bean_profiles for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists green_bean_profiles_insert_own on public.green_bean_profiles;
create policy green_bean_profiles_insert_own on public.green_bean_profiles for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists green_bean_profiles_select_own on public.green_bean_profiles;
create policy green_bean_profiles_select_own on public.green_bean_profiles for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists green_bean_profiles_update_own on public.green_bean_profiles;
create policy green_bean_profiles_update_own on public.green_bean_profiles for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists inventory_balances_delete_own on public.inventory_balances;
create policy inventory_balances_delete_own on public.inventory_balances for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists inventory_balances_insert_own on public.inventory_balances;
create policy inventory_balances_insert_own on public.inventory_balances for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists inventory_balances_select_own on public.inventory_balances;
create policy inventory_balances_select_own on public.inventory_balances for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists inventory_balances_update_own on public.inventory_balances;
create policy inventory_balances_update_own on public.inventory_balances for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists inv_doc_lines_delete on public.inventory_document_lines;
create policy inv_doc_lines_delete on public.inventory_document_lines for delete to authenticated using ((EXISTS ( SELECT 1
   FROM inventory_documents d
  WHERE ((d.id = inventory_document_lines.document_id) AND (d.owner_id = (select auth.uid()))))));

drop policy if exists inv_doc_lines_insert on public.inventory_document_lines;
create policy inv_doc_lines_insert on public.inventory_document_lines for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM inventory_documents d
  WHERE ((d.id = inventory_document_lines.document_id) AND (d.owner_id = (select auth.uid()))))));

drop policy if exists inv_doc_lines_select on public.inventory_document_lines;
create policy inv_doc_lines_select on public.inventory_document_lines for select to authenticated using ((EXISTS ( SELECT 1
   FROM inventory_documents d
  WHERE ((d.id = inventory_document_lines.document_id) AND (d.owner_id = (select auth.uid()))))));

drop policy if exists inv_doc_lines_update on public.inventory_document_lines;
create policy inv_doc_lines_update on public.inventory_document_lines for update to authenticated using ((EXISTS ( SELECT 1
   FROM inventory_documents d
  WHERE ((d.id = inventory_document_lines.document_id) AND (d.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM inventory_documents d
  WHERE ((d.id = inventory_document_lines.document_id) AND (d.owner_id = (select auth.uid()))))));

drop policy if exists inventory_documents_delete_own on public.inventory_documents;
create policy inventory_documents_delete_own on public.inventory_documents for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists inventory_documents_insert_own on public.inventory_documents;
create policy inventory_documents_insert_own on public.inventory_documents for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists inventory_documents_select_own on public.inventory_documents;
create policy inventory_documents_select_own on public.inventory_documents for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists inventory_documents_update_own on public.inventory_documents;
create policy inventory_documents_update_own on public.inventory_documents for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists inventory_movements_insert_own on public.inventory_movements;
create policy inventory_movements_insert_own on public.inventory_movements for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists inventory_movements_select_own on public.inventory_movements;
create policy inventory_movements_select_own on public.inventory_movements for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists locations_delete_own on public.locations;
create policy locations_delete_own on public.locations for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists locations_insert_own on public.locations;
create policy locations_insert_own on public.locations for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists locations_select_own on public.locations;
create policy locations_select_own on public.locations for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists locations_update_own on public.locations;
create policy locations_update_own on public.locations for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists order_items_delete on public.order_items;
create policy order_items_delete on public.order_items for delete to authenticated using ((EXISTS ( SELECT 1
   FROM orders o
  WHERE ((o.id = order_items.order_id) AND (o.owner_id = (select auth.uid()))))));

drop policy if exists order_items_insert on public.order_items;
create policy order_items_insert on public.order_items for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM orders o
  WHERE ((o.id = order_items.order_id) AND (o.owner_id = (select auth.uid()))))));

drop policy if exists order_items_select on public.order_items;
create policy order_items_select on public.order_items for select to authenticated using ((EXISTS ( SELECT 1
   FROM orders o
  WHERE ((o.id = order_items.order_id) AND (o.owner_id = (select auth.uid()))))));

drop policy if exists order_items_update on public.order_items;
create policy order_items_update on public.order_items for update to authenticated using ((EXISTS ( SELECT 1
   FROM orders o
  WHERE ((o.id = order_items.order_id) AND (o.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM orders o
  WHERE ((o.id = order_items.order_id) AND (o.owner_id = (select auth.uid()))))));

drop policy if exists orders_delete_own on public.orders;
create policy orders_delete_own on public.orders for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists orders_insert_own on public.orders;
create policy orders_insert_own on public.orders for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists orders_select_own on public.orders;
create policy orders_select_own on public.orders for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists orders_update_own on public.orders;
create policy orders_update_own on public.orders for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists bom_lines_delete on public.packaging_bom_lines;
create policy bom_lines_delete on public.packaging_bom_lines for delete to authenticated using ((EXISTS ( SELECT 1
   FROM packaging_boms b
  WHERE ((b.id = packaging_bom_lines.packaging_bom_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists bom_lines_insert on public.packaging_bom_lines;
create policy bom_lines_insert on public.packaging_bom_lines for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM packaging_boms b
  WHERE ((b.id = packaging_bom_lines.packaging_bom_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists bom_lines_select on public.packaging_bom_lines;
create policy bom_lines_select on public.packaging_bom_lines for select to authenticated using ((EXISTS ( SELECT 1
   FROM packaging_boms b
  WHERE ((b.id = packaging_bom_lines.packaging_bom_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists bom_lines_update on public.packaging_bom_lines;
create policy bom_lines_update on public.packaging_bom_lines for update to authenticated using ((EXISTS ( SELECT 1
   FROM packaging_boms b
  WHERE ((b.id = packaging_bom_lines.packaging_bom_id) AND (b.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM packaging_boms b
  WHERE ((b.id = packaging_bom_lines.packaging_bom_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists packaging_boms_delete_own on public.packaging_boms;
create policy packaging_boms_delete_own on public.packaging_boms for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists packaging_boms_insert_own on public.packaging_boms;
create policy packaging_boms_insert_own on public.packaging_boms for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists packaging_boms_select_own on public.packaging_boms;
create policy packaging_boms_select_own on public.packaging_boms for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists packaging_boms_update_own on public.packaging_boms;
create policy packaging_boms_update_own on public.packaging_boms for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists packaging_materials_delete_own on public.packaging_materials;
create policy packaging_materials_delete_own on public.packaging_materials for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists packaging_materials_insert_own on public.packaging_materials;
create policy packaging_materials_insert_own on public.packaging_materials for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists packaging_materials_select_own on public.packaging_materials;
create policy packaging_materials_select_own on public.packaging_materials for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists packaging_materials_update_own on public.packaging_materials;
create policy packaging_materials_update_own on public.packaging_materials for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));
