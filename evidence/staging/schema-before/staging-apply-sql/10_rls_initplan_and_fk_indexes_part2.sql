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
