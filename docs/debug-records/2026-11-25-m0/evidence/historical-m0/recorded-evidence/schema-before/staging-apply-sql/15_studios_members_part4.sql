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
