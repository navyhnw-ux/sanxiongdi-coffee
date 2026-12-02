# Mini-program cloud adapter: schema and RPC review

Review baseline: codex/consumer-storefront-traceability-ui at cd4a34c8a08f430e6aeb839d7af975f6bf9eeff4.
Scope: read-only review of committed SQL and application code. No database was connected or modified.

## Confirmed existing PostgreSQL model

The repository already contains the SaaS workspace columns added in 20261115_studios_members.sql:
- public.studios(id uuid, created_by uuid, ...)
- studio_id is added to public.skus, public.finished_lots, public.finished_lot_movements, public.finished_lot_reservations, and other production tables.
- public.skus.id and public.finished_lots.id are text identifiers.
- public.finished_lots has on_hand_bags, pending_bags, released_bags, rejected_bags, quarantined_bags and reserved_bags.
- The stock partition invariant is pending + released + rejected + quarantined = on_hand; reserved_bags <= released_bags.
- public.finished_lot_movements has studio_id, movement_type, direction, quantity_bags, quality_status, balance_after_on_hand and balance_after_reserved.

Existing B2B order model:
- public.orders.customer_id points to public.customers.
- public.order_items point to public.skus and carry quantity_bags / shipped_bags.
- public.finished_lot_reservations bind B2B order_items to finished_lots.
- public.shipments / public.shipment_lines are the B2B shipment workflow.

Therefore consumer retail orders must not be represented as B2B orders with a fake customer. Separate mp_orders and mp_order_items are appropriate; they can reference the same internal SKU and finished lot records.

## Critical RPC finding: do not reuse r82_post_shipment

The current public.r82_post_shipment(p_studio_id, p_payload) is not a safe mini-program shipment primitive.

Observed behavior:
1. It checks writer membership for the studio, then inserts a B2B shipment.
2. It iterates arbitrary finishedLotId + bags payload lines.
3. It checks only that released_bags >= requested bags.
4. It decrements on_hand_bags and released_bags.
5. It decrements reserved_bags by LEAST(global reserved_bags, requested bags).

It does not verify that the submitted lot quantity is reserved for the given order_item / order. It can therefore consume a reservation quantity belonging to another order if called with an unrelated lot/quantity. It also does not check shipment quantities against B2B order item remaining quantities in this function.

This is not proof of an exploitable public endpoint by itself: the RPC is restricted to authenticated studio writers. It is, however, a domain-level correctness gap for any caller that assumes the function enforces reservation ownership. Do not call it from consumer retail and do not copy its reservation-decrement behavior.

## Corrections required before executable migration

The first draft schema at supabase/drafts/20261202_mp_cloud_orders_inventory_logistics.sql is intentionally non-executable and must be reviewed further. Before converting it into ordered migrations:

1. Add a partial unique index on mp_customer_addresses(account_id) WHERE is_default, so one account cannot have two default addresses.
2. Do not rely on independent REST writes for default-address changes, session rotation, order creation, cancellation or shipment posting. Implement SECURITY DEFINER RPCs with fixed search_path, strict input validation, explicit grants to service_role only, and transaction-level row locks.
3. Verify all table columns and FK types against the exact Staging schema. The committed source migration is a baseline, not proof that a remote Staging database has the same applied schema.
4. Enforce storefront / SKU / lot studio consistency inside the RPC. A matching id alone is not sufficient; validate studio_id at every join.
5. Use deterministic lock ordering for multiple SKU / lot reservations to reduce deadlocks.
6. For FIFO, select only released lots for the mapped SKU and storefront studio; order by production / release time plus stable id; lock candidates with FOR UPDATE SKIP LOCKED only if retry semantics are explicitly designed. Otherwise use FOR UPDATE and return a retryable conflict.
7. Check available quantity using released_bags - reserved_bags. The order transaction must lock every candidate lot before computing the final allocation.
8. When creating an order, store the exact lot allocations. When cancelling, release only the still-unfulfilled reservation quantity. When shipping, consume only the reservation rows attached to the order line.
9. Shipment posting must maintain the lot partition: decrement on_hand_bags and released_bags by the shipped amount; decrement reserved_bags by that same order's fulfilled reserved amount. Append one finished_lot_movements row per lot movement.
10. Add a shipment event table before presenting a consumer timeline or claiming carrier-polling support.

## SKU mapping / availability contract

The existing consumer menu is a static display catalogue in src/domain/mp/menu-catalog.ts. Its ids such as rock_blend_1_227 are not proven to equal public.skus.id.

The cloud catalog must join:
- mp_catalog_skus.mp_sku_id (public-facing stable identifier)
- mp_catalog_skus.internal_sku_id (real public.skus.id)
- public.skus.studio_id and product relationship
- released finished_lots for the same studio_id + sku_id

A menu item without a verified mapping must be unavailable, not default to in_stock. A mapping may be enabled only after merchant configuration and validation. Price remains server-owned; the client sends SKU and quantity only.

## Edge Function security contract

Current Supabase docs (checked 2026-12-02) document SUPABASE_SECRET_KEYS as a JSON dictionary of named secret keys injected into Edge Functions. Parse the dictionary and select the configured key; do not assume the value is a plain string. The secret key bypasses RLS and must never enter Next.js client bundles or mini-program requests.

For a function called using a publishable key, configure verify_jwt = false and send the publishable key in apikey only. Do not put a publishable/secret API key in Authorization: Bearer when using the new key format; Supabase documents gateway JWT validation incompatibility for that pattern. The function must independently validate the custom mini-program session token and must separately validate real Supabase user JWT + studio membership for merchant operations.

## Next implementation slices

Slice A — consumer identity + address persistence:
- Add Edge Function with explicit operations: wx-login, refresh, logout, me, address list/create/update/delete.
- Store only SHA-256 access / refresh token hashes. Do not persist WeChat session_key.
- Make refresh rotation atomic; reject replay.
- Make address default changes atomic and idempotent.
- Keep preview login available only in local/test; fail closed in production.
- Add route adapter tests and Deno function tests.

Slice B — cloud catalog + quote:
- Require configured storefront slug / app binding.
- Resolve studio_id server-side; never accept it as trusted client input.
- Return real availability from released lots less reserved quantity.
- No enabled mapping means PRODUCT_UNAVAILABLE.

Slice C — transactional order create / cancel:
- Use one RPC transaction for idempotency, order, order lines, FIFO reservation and stock counters.
- Verify same idempotency key + same body replays; changed body conflicts.
- Add concurrent integration tests for last-unit contention.

Slice D — merchant fulfillment / logistics:
- Verify Supabase user, active studio membership, role and target studio.
- Confirm / prepare / ship using consumer order records.
- Partial shipment must use exact reservation rows.
- Add tracking events and consumer-only read APIs.

No migration has been applied. No Edge Function has been deployed. No hosted database has been queried or modified.
