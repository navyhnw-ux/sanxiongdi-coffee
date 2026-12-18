-- Cloud bridge round-trips the existing optional roast analysis identity.
alter table public.roast_batches add column if not exists analysis_entity_key text;
