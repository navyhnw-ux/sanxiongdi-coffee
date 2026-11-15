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

drop policy if exists prod_in_delete on public.production_inputs;
create policy prod_in_delete on public.production_inputs for delete to authenticated using ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_inputs.production_run_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists prod_in_insert on public.production_inputs;
create policy prod_in_insert on public.production_inputs for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_inputs.production_run_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists prod_in_select on public.production_inputs;
create policy prod_in_select on public.production_inputs for select to authenticated using ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_inputs.production_run_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists prod_in_update on public.production_inputs;
create policy prod_in_update on public.production_inputs for update to authenticated using ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_inputs.production_run_id) AND (r.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_inputs.production_run_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists prod_out_delete on public.production_outputs;
create policy prod_out_delete on public.production_outputs for delete to authenticated using ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_outputs.production_run_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists prod_out_insert on public.production_outputs;
create policy prod_out_insert on public.production_outputs for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_outputs.production_run_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists prod_out_select on public.production_outputs;
create policy prod_out_select on public.production_outputs for select to authenticated using ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_outputs.production_run_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists prod_out_update on public.production_outputs;
create policy prod_out_update on public.production_outputs for update to authenticated using ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_outputs.production_run_id) AND (r.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM production_runs r
  WHERE ((r.id = production_outputs.production_run_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists production_runs_delete_own on public.production_runs;
create policy production_runs_delete_own on public.production_runs for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists production_runs_insert_own on public.production_runs;
create policy production_runs_insert_own on public.production_runs for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists production_runs_select_own on public.production_runs;
create policy production_runs_select_own on public.production_runs for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists production_runs_update_own on public.production_runs;
create policy production_runs_update_own on public.production_runs for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists products_delete_own on public.products;
create policy products_delete_own on public.products for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists products_insert_own on public.products;
create policy products_insert_own on public.products for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists products_select_own on public.products;
create policy products_select_own on public.products for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists products_update_own on public.products;
create policy products_update_own on public.products for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles for insert to authenticated with check ((id = (select auth.uid())));

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated using ((id = (select auth.uid())));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated using ((id = (select auth.uid()))) with check ((id = (select auth.uid())));

drop policy if exists recipe_ing_delete on public.recipe_ingredients;
create policy recipe_ing_delete on public.recipe_ingredients for delete to authenticated using ((EXISTS ( SELECT 1
   FROM (recipe_versions v
     JOIN recipes r ON ((r.id = v.recipe_id)))
  WHERE ((v.id = recipe_ingredients.recipe_version_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists recipe_ing_insert on public.recipe_ingredients;
create policy recipe_ing_insert on public.recipe_ingredients for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM (recipe_versions v
     JOIN recipes r ON ((r.id = v.recipe_id)))
  WHERE ((v.id = recipe_ingredients.recipe_version_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists recipe_ing_select on public.recipe_ingredients;
create policy recipe_ing_select on public.recipe_ingredients for select to authenticated using ((EXISTS ( SELECT 1
   FROM (recipe_versions v
     JOIN recipes r ON ((r.id = v.recipe_id)))
  WHERE ((v.id = recipe_ingredients.recipe_version_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists recipe_ing_update on public.recipe_ingredients;
create policy recipe_ing_update on public.recipe_ingredients for update to authenticated using ((EXISTS ( SELECT 1
   FROM (recipe_versions v
     JOIN recipes r ON ((r.id = v.recipe_id)))
  WHERE ((v.id = recipe_ingredients.recipe_version_id) AND (r.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM (recipe_versions v
     JOIN recipes r ON ((r.id = v.recipe_id)))
  WHERE ((v.id = recipe_ingredients.recipe_version_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists recipe_ver_delete on public.recipe_versions;
create policy recipe_ver_delete on public.recipe_versions for delete to authenticated using ((EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = recipe_versions.recipe_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists recipe_ver_insert on public.recipe_versions;
create policy recipe_ver_insert on public.recipe_versions for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = recipe_versions.recipe_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists recipe_ver_select on public.recipe_versions;
create policy recipe_ver_select on public.recipe_versions for select to authenticated using ((EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = recipe_versions.recipe_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists recipe_ver_update on public.recipe_versions;
create policy recipe_ver_update on public.recipe_versions for update to authenticated using ((EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = recipe_versions.recipe_id) AND (r.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM recipes r
  WHERE ((r.id = recipe_versions.recipe_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists recipes_delete_own on public.recipes;
create policy recipes_delete_own on public.recipes for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists recipes_insert_own on public.recipes;
create policy recipes_insert_own on public.recipes for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists recipes_select_own on public.recipes;
create policy recipes_select_own on public.recipes for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists recipes_update_own on public.recipes;
create policy recipes_update_own on public.recipes for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists roast_events_delete on public.roast_batch_events;
create policy roast_events_delete on public.roast_batch_events for delete to authenticated using ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_events.roast_batch_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists roast_events_insert on public.roast_batch_events;
create policy roast_events_insert on public.roast_batch_events for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_events.roast_batch_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists roast_events_select on public.roast_batch_events;
create policy roast_events_select on public.roast_batch_events for select to authenticated using ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_events.roast_batch_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists roast_events_update on public.roast_batch_events;
create policy roast_events_update on public.roast_batch_events for update to authenticated using ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_events.roast_batch_id) AND (b.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_events.roast_batch_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists roast_inputs_delete on public.roast_batch_inputs;
create policy roast_inputs_delete on public.roast_batch_inputs for delete to authenticated using ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_inputs.roast_batch_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists roast_inputs_insert on public.roast_batch_inputs;
create policy roast_inputs_insert on public.roast_batch_inputs for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_inputs.roast_batch_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists roast_inputs_select on public.roast_batch_inputs;
create policy roast_inputs_select on public.roast_batch_inputs for select to authenticated using ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_inputs.roast_batch_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists roast_inputs_update on public.roast_batch_inputs;
create policy roast_inputs_update on public.roast_batch_inputs for update to authenticated using ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_inputs.roast_batch_id) AND (b.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM roast_batches b
  WHERE ((b.id = roast_batch_inputs.roast_batch_id) AND (b.owner_id = (select auth.uid()))))));

drop policy if exists roast_batches_delete_own on public.roast_batches;
create policy roast_batches_delete_own on public.roast_batches for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roast_batches_insert_own on public.roast_batches;
create policy roast_batches_insert_own on public.roast_batches for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists roast_batches_select_own on public.roast_batches;
create policy roast_batches_select_own on public.roast_batches for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roast_batches_update_own on public.roast_batches;
create policy roast_batches_update_own on public.roast_batches for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists roast_experiments_delete_own on public.roast_experiments;
create policy roast_experiments_delete_own on public.roast_experiments for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roast_experiments_insert_own on public.roast_experiments;
create policy roast_experiments_insert_own on public.roast_experiments for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists roast_experiments_select_own on public.roast_experiments;
create policy roast_experiments_select_own on public.roast_experiments for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roast_experiments_update_own on public.roast_experiments;
create policy roast_experiments_update_own on public.roast_experiments for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists roast_files_delete_own on public.roast_files;
create policy roast_files_delete_own on public.roast_files for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roast_files_insert_own on public.roast_files;
create policy roast_files_insert_own on public.roast_files for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists roast_files_select_own on public.roast_files;
create policy roast_files_select_own on public.roast_files for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roast_files_update_own on public.roast_files;
create policy roast_files_update_own on public.roast_files for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists roasted_lots_delete_own on public.roasted_lots;
create policy roasted_lots_delete_own on public.roasted_lots for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roasted_lots_insert_own on public.roasted_lots;
create policy roasted_lots_insert_own on public.roasted_lots for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists roasted_lots_select_own on public.roasted_lots;
create policy roasted_lots_select_own on public.roasted_lots for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roasted_lots_update_own on public.roasted_lots;
create policy roasted_lots_update_own on public.roasted_lots for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists roaster_machines_delete_own on public.roaster_machines;
create policy roaster_machines_delete_own on public.roaster_machines for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roaster_machines_insert_own on public.roaster_machines;
create policy roaster_machines_insert_own on public.roaster_machines for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists roaster_machines_select_own on public.roaster_machines;
create policy roaster_machines_select_own on public.roaster_machines for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists roaster_machines_update_own on public.roaster_machines;
create policy roaster_machines_update_own on public.roaster_machines for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists return_lines_delete on public.sales_return_lines;
create policy return_lines_delete on public.sales_return_lines for delete to authenticated using ((EXISTS ( SELECT 1
   FROM sales_returns r
  WHERE ((r.id = sales_return_lines.return_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists return_lines_insert on public.sales_return_lines;
create policy return_lines_insert on public.sales_return_lines for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM sales_returns r
  WHERE ((r.id = sales_return_lines.return_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists return_lines_select on public.sales_return_lines;
create policy return_lines_select on public.sales_return_lines for select to authenticated using ((EXISTS ( SELECT 1
   FROM sales_returns r
  WHERE ((r.id = sales_return_lines.return_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists return_lines_update on public.sales_return_lines;
create policy return_lines_update on public.sales_return_lines for update to authenticated using ((EXISTS ( SELECT 1
   FROM sales_returns r
  WHERE ((r.id = sales_return_lines.return_id) AND (r.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM sales_returns r
  WHERE ((r.id = sales_return_lines.return_id) AND (r.owner_id = (select auth.uid()))))));

drop policy if exists sales_returns_delete_own on public.sales_returns;
create policy sales_returns_delete_own on public.sales_returns for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists sales_returns_insert_own on public.sales_returns;
create policy sales_returns_insert_own on public.sales_returns for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists sales_returns_select_own on public.sales_returns;
create policy sales_returns_select_own on public.sales_returns for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists sales_returns_update_own on public.sales_returns;
create policy sales_returns_update_own on public.sales_returns for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists shipment_lines_delete on public.shipment_lines;
create policy shipment_lines_delete on public.shipment_lines for delete to authenticated using ((EXISTS ( SELECT 1
   FROM shipments s
  WHERE ((s.id = shipment_lines.shipment_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists shipment_lines_insert on public.shipment_lines;
create policy shipment_lines_insert on public.shipment_lines for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM shipments s
  WHERE ((s.id = shipment_lines.shipment_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists shipment_lines_select on public.shipment_lines;
create policy shipment_lines_select on public.shipment_lines for select to authenticated using ((EXISTS ( SELECT 1
   FROM shipments s
  WHERE ((s.id = shipment_lines.shipment_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists shipment_lines_update on public.shipment_lines;
create policy shipment_lines_update on public.shipment_lines for update to authenticated using ((EXISTS ( SELECT 1
   FROM shipments s
  WHERE ((s.id = shipment_lines.shipment_id) AND (s.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM shipments s
  WHERE ((s.id = shipment_lines.shipment_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists shipments_delete_own on public.shipments;
create policy shipments_delete_own on public.shipments for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists shipments_insert_own on public.shipments;
create policy shipments_insert_own on public.shipments for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists shipments_select_own on public.shipments;
create policy shipments_select_own on public.shipments for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists shipments_update_own on public.shipments;
create policy shipments_update_own on public.shipments for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists skus_delete_own on public.skus;
create policy skus_delete_own on public.skus for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists skus_insert_own on public.skus;
create policy skus_insert_own on public.skus for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists skus_select_own on public.skus;
create policy skus_select_own on public.skus for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists skus_update_own on public.skus;
create policy skus_update_own on public.skus for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists stocktake_lines_delete on public.stocktake_lines;
create policy stocktake_lines_delete on public.stocktake_lines for delete to authenticated using ((EXISTS ( SELECT 1
   FROM stocktakes s
  WHERE ((s.id = stocktake_lines.stocktake_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists stocktake_lines_insert on public.stocktake_lines;
create policy stocktake_lines_insert on public.stocktake_lines for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM stocktakes s
  WHERE ((s.id = stocktake_lines.stocktake_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists stocktake_lines_select on public.stocktake_lines;
create policy stocktake_lines_select on public.stocktake_lines for select to authenticated using ((EXISTS ( SELECT 1
   FROM stocktakes s
  WHERE ((s.id = stocktake_lines.stocktake_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists stocktake_lines_update on public.stocktake_lines;
create policy stocktake_lines_update on public.stocktake_lines for update to authenticated using ((EXISTS ( SELECT 1
   FROM stocktakes s
  WHERE ((s.id = stocktake_lines.stocktake_id) AND (s.owner_id = (select auth.uid())))))) with check ((EXISTS ( SELECT 1
   FROM stocktakes s
  WHERE ((s.id = stocktake_lines.stocktake_id) AND (s.owner_id = (select auth.uid()))))));

drop policy if exists stocktakes_delete_own on public.stocktakes;
create policy stocktakes_delete_own on public.stocktakes for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists stocktakes_insert_own on public.stocktakes;
create policy stocktakes_insert_own on public.stocktakes for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists stocktakes_select_own on public.stocktakes;
create policy stocktakes_select_own on public.stocktakes for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists stocktakes_update_own on public.stocktakes;
create policy stocktakes_update_own on public.stocktakes for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists suggestion_runs_delete_own on public.suggestion_runs;
create policy suggestion_runs_delete_own on public.suggestion_runs for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists suggestion_runs_insert_own on public.suggestion_runs;
create policy suggestion_runs_insert_own on public.suggestion_runs for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists suggestion_runs_select_own on public.suggestion_runs;
create policy suggestion_runs_select_own on public.suggestion_runs for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists suggestion_runs_update_own on public.suggestion_runs;
create policy suggestion_runs_update_own on public.suggestion_runs for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

drop policy if exists suppliers_delete_own on public.suppliers;
create policy suppliers_delete_own on public.suppliers for delete to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists suppliers_insert_own on public.suppliers;
create policy suppliers_insert_own on public.suppliers for insert to authenticated with check ((owner_id = (select auth.uid())));

drop policy if exists suppliers_select_own on public.suppliers;
create policy suppliers_select_own on public.suppliers for select to authenticated using ((owner_id = (select auth.uid())));

drop policy if exists suppliers_update_own on public.suppliers;
create policy suppliers_update_own on public.suppliers for update to authenticated using ((owner_id = (select auth.uid()))) with check ((owner_id = (select auth.uid())));

-- ========== FK indexes (55) ==========
create index if not exists cost_entries_production_run_id_idx on public.cost_entries (production_run_id);
create index if not exists cupping_observations_session_id_idx on public.cupping_observations (session_id);
create index if not exists cupping_sessions_template_version_id_idx on public.cupping_sessions (template_version_id);
create index if not exists curve_analysis_runs_roast_file_id_idx on public.curve_analysis_runs (roast_file_id);
create index if not exists experiment_results_control_cupping_session_id_idx on public.experiment_results (control_cupping_session_id);
create index if not exists experiment_results_experiment_id_idx on public.experiment_results (experiment_id);
create index if not exists experiment_results_treatment_cupping_session_id_idx on public.experiment_results (treatment_cupping_session_id);
create index if not exists experiment_variables_experiment_id_idx on public.experiment_variables (experiment_id);
create index if not exists finished_lot_reservations_finished_lot_id_idx on public.finished_lot_reservations (finished_lot_id);
create index if not exists finished_lot_reservations_order_id_idx on public.finished_lot_reservations (order_id);
create index if not exists finished_lot_reservations_order_item_id_idx on public.finished_lot_reservations (order_item_id);
create index if not exists green_bean_lots_profile_id_idx on public.green_bean_lots (profile_id);
create index if not exists green_bean_lots_supplier_id_idx on public.green_bean_lots (supplier_id);
create index if not exists inventory_balances_green_bean_lot_id_idx on public.inventory_balances (green_bean_lot_id);
create index if not exists inventory_balances_location_id_idx on public.inventory_balances (location_id);
create index if not exists inventory_document_lines_green_bean_lot_id_idx on public.inventory_document_lines (green_bean_lot_id);
create index if not exists inventory_document_lines_location_id_idx on public.inventory_document_lines (location_id);
create index if not exists inventory_documents_reference_document_id_idx on public.inventory_documents (reference_document_id);
create index if not exists inventory_movements_document_id_idx on public.inventory_movements (document_id);
create index if not exists inventory_movements_document_line_id_idx on public.inventory_movements (document_line_id);
create index if not exists inventory_movements_green_bean_lot_id_idx on public.inventory_movements (green_bean_lot_id);
create index if not exists inventory_movements_location_id_idx on public.inventory_movements (location_id);
create index if not exists order_items_sku_id_idx on public.order_items (sku_id);
create index if not exists orders_customer_id_idx on public.orders (customer_id);
create index if not exists packaging_boms_sku_id_idx on public.packaging_boms (sku_id);
create index if not exists production_inputs_green_bean_lot_id_idx on public.production_inputs (green_bean_lot_id);
create index if not exists production_inputs_packaging_material_id_idx on public.production_inputs (packaging_material_id);
create index if not exists production_inputs_roasted_lot_id_idx on public.production_inputs (roasted_lot_id);
create index if not exists production_outputs_finished_lot_id_idx on public.production_outputs (finished_lot_id);
create index if not exists production_outputs_roasted_lot_id_idx on public.production_outputs (roasted_lot_id);
create index if not exists production_runs_packaging_bom_id_idx on public.production_runs (packaging_bom_id);
create index if not exists production_runs_recipe_version_id_idx on public.production_runs (recipe_version_id);
create index if not exists recipe_ingredients_component_sku_id_idx on public.recipe_ingredients (component_sku_id);
create index if not exists recipe_ingredients_green_bean_lot_id_idx on public.recipe_ingredients (green_bean_lot_id);
create index if not exists recipe_ingredients_roasted_lot_id_idx on public.recipe_ingredients (roasted_lot_id);
create index if not exists recipes_product_id_idx on public.recipes (product_id);
create index if not exists roast_batch_events_roast_batch_id_idx on public.roast_batch_events (roast_batch_id);
create index if not exists roast_batch_inputs_issue_document_id_idx on public.roast_batch_inputs (issue_document_id);
create index if not exists roast_batch_inputs_location_id_idx on public.roast_batch_inputs (location_id);
create index if not exists roast_batches_machine_id_idx on public.roast_batches (machine_id);
create index if not exists roast_experiments_control_roast_batch_id_idx on public.roast_experiments (control_roast_batch_id);
create index if not exists roast_experiments_treatment_roast_batch_id_idx on public.roast_experiments (treatment_roast_batch_id);
create index if not exists roasted_lots_roast_batch_id_idx on public.roasted_lots (roast_batch_id);
create index if not exists sales_return_lines_finished_lot_id_idx on public.sales_return_lines (finished_lot_id);
create index if not exists sales_return_lines_sku_id_idx on public.sales_return_lines (sku_id);
create index if not exists sales_returns_order_id_idx on public.sales_returns (order_id);
create index if not exists sales_returns_shipment_id_idx on public.sales_returns (shipment_id);
create index if not exists shipment_lines_finished_lot_id_idx on public.shipment_lines (finished_lot_id);
create index if not exists shipment_lines_order_item_id_idx on public.shipment_lines (order_item_id);
create index if not exists shipment_lines_reservation_id_idx on public.shipment_lines (reservation_id);
create index if not exists skus_product_id_idx on public.skus (product_id);
create index if not exists stocktake_lines_finished_lot_id_idx on public.stocktake_lines (finished_lot_id);
create index if not exists stocktake_lines_green_bean_lot_id_idx on public.stocktake_lines (green_bean_lot_id);
create index if not exists stocktake_lines_location_id_idx on public.stocktake_lines (location_id);
create index if not exists stocktake_lines_roasted_lot_id_idx on public.stocktake_lines (roasted_lot_id);

-- ========== owner_id leading indexes (gaps) ==========
create index if not exists audit_logs_owner_id_idx on public.audit_logs (owner_id);
create index if not exists cost_entries_owner_id_idx on public.cost_entries (owner_id);
create index if not exists cupping_sessions_owner_id_idx on public.cupping_sessions (owner_id);
create index if not exists curve_analysis_runs_owner_id_idx on public.curve_analysis_runs (owner_id);
create index if not exists finished_lot_movements_owner_id_idx on public.finished_lot_movements (owner_id);
create index if not exists packaging_boms_owner_id_idx on public.packaging_boms (owner_id);
create index if not exists roast_files_owner_id_idx on public.roast_files (owner_id);
create index if not exists suggestion_runs_owner_id_idx on public.suggestion_runs (owner_id);
