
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

