-- Preserve function identity and grants. No historical balances are rewritten.
create or replace function private.r82_lock_balance(
  p_studio_id uuid, p_lot_id text, p_location_id text, p_owner_id uuid
) returns public.inventory_balances
language plpgsql security definer set search_path = '' as $$
declare b public.inventory_balances;
begin
  select * into b from public.inventory_balances
  where studio_id = p_studio_id and green_bean_lot_id = p_lot_id and location_id = p_location_id
    and owner_id = p_owner_id
  for update;
  if not found then
    insert into public.inventory_balances (
      id, owner_id, studio_id, green_bean_lot_id, location_id,
      on_hand_grams, released_qty, pending_qty, quarantined_qty, rejected_qty, reserved_qty, updated_at
    ) values (
      gen_random_uuid()::text, p_owner_id, p_studio_id, p_lot_id, p_location_id,
      0,0,0,0,0,0, now()
    )
    on conflict (owner_id, green_bean_lot_id, location_id) do nothing
    returning * into b;
    if not found then
      -- At READ COMMITTED this statement sees the committed winner. Never
      -- reuse a row outside the requested studio, even on a legacy key collision.
      select * into b from public.inventory_balances
      where studio_id = p_studio_id and owner_id = p_owner_id
        and green_bean_lot_id = p_lot_id and location_id = p_location_id
      for update;
      if not found then
        raise exception 'CONFLICT' using errcode = '40001';
      end if;
    end if;
  end if;
  return b;
end;
$$;
