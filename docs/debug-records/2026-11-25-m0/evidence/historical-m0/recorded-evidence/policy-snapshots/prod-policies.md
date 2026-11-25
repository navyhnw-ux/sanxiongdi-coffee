<!-- 来源：生产 ehtorkecueqatwympgsy pg_policies；类型：已运行（只读 SQL，经 Supabase MCP）；导出时间 2026-11-24 约 18:10 (UTC+8)；不含个人信息 -->
# 生产 RLS 策略快照（205 条，schema public/storage）

| 表 | 策略 | 命令 | 角色 | USING | WITH CHECK |
|---|---|---|---|---|---|
| audit_logs | audit_logs_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| audit_logs | audit_logs_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| cost_entries | cost_entries_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| cost_entries | cost_entries_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cost_entries | cost_entries_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| cost_entries | cost_entries_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_observations | cupping_observations_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| cupping_observations | cupping_observations_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_observations | cupping_observations_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| cupping_observations | cupping_observations_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_scores | cupping_scores_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| cupping_scores | cupping_scores_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_scores | cupping_scores_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| cupping_scores | cupping_scores_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_sessions | cupping_sessions_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| cupping_sessions | cupping_sessions_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_sessions | cupping_sessions_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| cupping_sessions | cupping_sessions_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_template_versions | cupping_template_versions_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| cupping_template_versions | cupping_template_versions_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_template_versions | cupping_template_versions_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| cupping_template_versions | cupping_template_versions_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_templates | cupping_templates_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| cupping_templates | cupping_templates_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| cupping_templates | cupping_templates_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| cupping_templates | cupping_templates_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| curve_analysis_runs | curve_analysis_runs_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| curve_analysis_runs | curve_analysis_runs_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| curve_analysis_runs | curve_analysis_runs_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| curve_analysis_runs | curve_analysis_runs_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| customers | customers_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| customers | customers_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| customers | customers_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| customers | customers_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| experiment_results | experiment_results_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| experiment_results | experiment_results_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| experiment_results | experiment_results_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| experiment_results | experiment_results_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| experiment_variables | experiment_variables_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| experiment_variables | experiment_variables_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| experiment_variables | experiment_variables_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| experiment_variables | experiment_variables_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| finished_lot_movements | finished_lot_movements_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| finished_lot_movements | finished_lot_movements_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| finished_lot_reservations | finished_lot_reservations_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| finished_lot_reservations | finished_lot_reservations_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| finished_lot_reservations | finished_lot_reservations_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| finished_lot_reservations | finished_lot_reservations_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| finished_lots | finished_lots_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| finished_lots | finished_lots_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| finished_lots | finished_lots_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| finished_lots | finished_lots_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| green_bean_lots | green_bean_lots_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| green_bean_lots | green_bean_lots_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| green_bean_lots | green_bean_lots_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| green_bean_lots | green_bean_lots_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| green_bean_profiles | green_bean_profiles_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| green_bean_profiles | green_bean_profiles_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| green_bean_profiles | green_bean_profiles_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| green_bean_profiles | green_bean_profiles_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| inventory_balances | inventory_balances_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| inventory_balances | inventory_balances_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| inventory_balances | inventory_balances_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| inventory_balances | inventory_balances_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| inventory_document_lines | inventory_document_lines_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| inventory_document_lines | inventory_document_lines_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| inventory_document_lines | inventory_document_lines_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| inventory_document_lines | inventory_document_lines_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| inventory_documents | inventory_documents_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| inventory_documents | inventory_documents_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| inventory_documents | inventory_documents_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| inventory_documents | inventory_documents_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| inventory_movements | inventory_movements_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| inventory_movements | inventory_movements_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| locations | locations_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| locations | locations_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| locations | locations_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| locations | locations_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| order_items | order_items_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| order_items | order_items_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| order_items | order_items_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| order_items | order_items_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| orders | orders_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| orders | orders_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| orders | orders_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| orders | orders_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| packaging_bom_lines | packaging_bom_lines_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| packaging_bom_lines | packaging_bom_lines_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| packaging_bom_lines | packaging_bom_lines_select | SELECT | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| packaging_bom_lines | packaging_bom_lines_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| packaging_boms | packaging_boms_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| packaging_boms | packaging_boms_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| packaging_boms | packaging_boms_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| packaging_boms | packaging_boms_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| packaging_materials | packaging_materials_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| packaging_materials | packaging_materials_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| packaging_materials | packaging_materials_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| packaging_materials | packaging_materials_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| production_inputs | production_inputs_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| production_inputs | production_inputs_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| production_inputs | production_inputs_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| production_inputs | production_inputs_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| production_outputs | production_outputs_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| production_outputs | production_outputs_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| production_outputs | production_outputs_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| production_outputs | production_outputs_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| production_runs | production_runs_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| production_runs | production_runs_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| production_runs | production_runs_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| production_runs | production_runs_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| products | products_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| products | products_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| products | products_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| products | products_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| profiles | profiles_insert_own | INSERT | {authenticated} | `` | `(id = ( SELECT auth.uid() AS uid))` |
| profiles | profiles_select_own | SELECT | {authenticated} | `(id = ( SELECT auth.uid() AS uid))` | `` |
| profiles | profiles_update_own | UPDATE | {authenticated} | `(id = ( SELECT auth.uid() AS uid))` | `(id = ( SELECT auth.uid() AS uid))` |
| recipe_ingredients | recipe_ingredients_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| recipe_ingredients | recipe_ingredients_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| recipe_ingredients | recipe_ingredients_select | SELECT | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| recipe_ingredients | recipe_ingredients_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| recipe_versions | recipe_versions_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| recipe_versions | recipe_versions_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| recipe_versions | recipe_versions_select | SELECT | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| recipe_versions | recipe_versions_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| recipes | recipes_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| recipes | recipes_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| recipes | recipes_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| recipes | recipes_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_batch_events | roast_batch_events_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| roast_batch_events | roast_batch_events_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_batch_events | roast_batch_events_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| roast_batch_events | roast_batch_events_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_batch_inputs | roast_batch_inputs_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| roast_batch_inputs | roast_batch_inputs_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_batch_inputs | roast_batch_inputs_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| roast_batch_inputs | roast_batch_inputs_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_batches | roast_batches_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| roast_batches | roast_batches_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_batches | roast_batches_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| roast_batches | roast_batches_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_experiments | roast_experiments_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| roast_experiments | roast_experiments_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_experiments | roast_experiments_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| roast_experiments | roast_experiments_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_files | roast_files_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| roast_files | roast_files_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roast_files | roast_files_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| roast_files | roast_files_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roasted_lots | roasted_lots_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| roasted_lots | roasted_lots_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roasted_lots | roasted_lots_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| roasted_lots | roasted_lots_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roaster_machines | roaster_machines_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| roaster_machines | roaster_machines_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| roaster_machines | roaster_machines_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| roaster_machines | roaster_machines_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| sales_return_lines | sales_return_lines_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| sales_return_lines | sales_return_lines_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| sales_return_lines | sales_return_lines_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| sales_return_lines | sales_return_lines_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| sales_returns | sales_returns_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| sales_returns | sales_returns_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| sales_returns | sales_returns_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| sales_returns | sales_returns_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| shipment_lines | shipment_lines_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| shipment_lines | shipment_lines_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| shipment_lines | shipment_lines_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| shipment_lines | shipment_lines_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| shipments | shipments_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| shipments | shipments_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| shipments | shipments_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| shipments | shipments_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| skus | skus_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| skus | skus_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| skus | skus_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| skus | skus_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| stocktake_lines | stocktake_lines_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| stocktake_lines | stocktake_lines_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| stocktake_lines | stocktake_lines_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| stocktake_lines | stocktake_lines_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| stocktakes | stocktakes_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| stocktakes | stocktakes_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| stocktakes | stocktakes_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| stocktakes | stocktakes_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| studio_invites | studio_invites_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text])` | `` |
| studio_invites | studio_invites_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text])` |
| studio_invites | studio_invites_select | SELECT | {authenticated} | `(private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text]) OR (lower(email) = lower(COALESCE(private.current_user_email(), ''::text))))` | `` |
| studio_invites | studio_invites_update | UPDATE | {authenticated} | `(private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text]) OR (lower(email) = lower(COALESCE(private.current_user_email(), ''::text))))` | `true` |
| studio_members | studio_members_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text])` | `` |
| studio_members | studio_members_insert | INSERT | {authenticated} | `` | `(private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text]) OR ((user_id = ( SELECT auth.uid() AS uid)) AND (role = 'owner'::text)))` |
| studio_members | studio_members_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| studio_members | studio_members_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text])` |
| studios | studios_delete | DELETE | {authenticated} | `private.has_studio_role(id, ARRAY['owner'::text])` | `` |
| studios | studios_insert | INSERT | {authenticated} | `` | `(created_by = ( SELECT auth.uid() AS uid))` |
| studios | studios_select | SELECT | {authenticated} | `private.is_studio_member(id)` | `` |
| studios | studios_update | UPDATE | {authenticated} | `private.has_studio_role(id, ARRAY['owner'::text])` | `private.has_studio_role(id, ARRAY['owner'::text])` |
| suggestion_runs | suggestion_runs_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| suggestion_runs | suggestion_runs_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| suggestion_runs | suggestion_runs_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| suggestion_runs | suggestion_runs_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| suppliers | suppliers_delete | DELETE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `` |
| suppliers | suppliers_insert | INSERT | {authenticated} | `` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
| suppliers | suppliers_select | SELECT | {authenticated} | `private.is_studio_member(studio_id)` | `` |
| suppliers | suppliers_update | UPDATE | {authenticated} | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` | `private.has_studio_role(studio_id, ARRAY['owner'::text, 'manager'::text, 'roaster'::text])` |
