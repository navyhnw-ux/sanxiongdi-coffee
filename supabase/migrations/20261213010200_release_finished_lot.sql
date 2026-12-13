-- Release pending packaged bags and their ledger movement atomically.
create function private.release_finished_lot(p_studio_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  lot public.finished_lots%rowtype;
begin
  perform private.r82_require_writer(p_studio_id);
  select * into lot from public.finished_lots
    where id = p_payload->>'finishedLotId' and studio_id = p_studio_id for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if lot.pending_bags <= 0 then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;

  update public.finished_lots set
    pending_bags = 0,
    released_bags = lot.released_bags + lot.pending_bags,
    quality_status = case when lot.quarantined_bags > 0 then 'quarantined' else 'released' end,
    updated_at = statement_timestamp()
  where id = lot.id and studio_id = p_studio_id;

  insert into public.finished_lot_movements
    (id, studio_id, owner_id, finished_lot_id, movement_type, direction, quantity_bags,
     quality_status, balance_after_on_hand, balance_after_reserved, reference_type, reference_id)
  values (pg_catalog.gen_random_uuid()::text, p_studio_id, lot.owner_id, lot.id, 'quality_release', 'in',
    lot.pending_bags, 'released', lot.on_hand_bags, lot.reserved_bags, 'finished_lot', lot.id);
  return jsonb_build_object('ok', true, 'releasedBags', lot.pending_bags);
end;
$$;
revoke all on function private.release_finished_lot(uuid, jsonb) from public, anon, authenticated;
grant execute on function private.release_finished_lot(uuid, jsonb) to authenticated;

create or replace function public.r82_release_finished_quality(p_studio_id uuid, p_payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.release_finished_lot(p_studio_id, p_payload);
$$;
revoke all on function public.r82_release_finished_quality(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.r82_release_finished_quality(uuid, jsonb) to authenticated;
