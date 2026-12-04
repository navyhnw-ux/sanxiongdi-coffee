# Mini-program cloud launch hardening — 2026-12-04

## Scope

This branch hardens the existing draft retail transaction RPCs. It does not deploy database changes or claim the mini-program is ready for production.

## Changes in `supabase/drafts/20261202_mp_retail_rpcs.sql`

- Order creation requires an active storefront matching the supplied studio and owner scope.
- Catalog mapping lookups verify that the mapped internal SKU belongs to the same product, studio and owner.
- Order creation validates a bounded, non-empty line array and a bounded idempotency key / SHA-256 request hash.
- Shipping address snapshots use an explicit fulfillment-field allowlist rather than serializing the entire address row.
- Order codes use a longer random suffix.
- Shipment posting validates idempotency key/hash and bounded partial-shipment arrays, rejects duplicate reservation IDs, and performs the replay check after locking the order row.
- Shipment/cancellation stock updates are guarded against on-hand, released and reserved underflow; each guarded update checks that a row changed.
- Shipment and reservation lot lookups are constrained to the matching studio and owner.

## Validation performed

Static source inspection confirms the storefront guard, address allowlist, stronger order-code suffix, idempotency validation, duplicate reservation rejection, stock underflow guards and service-role-only grants are present.

This is **not** a substitute for executing the SQL against Staging. The SQL remains under `supabase/drafts/`; no migration was applied and no hosted database was changed.

## Remaining launch blockers

1. Run the full draft against a disposable local PostgreSQL restore and resolve SQL/runtime errors.
2. Add transaction-level tests for concurrent order creation, idempotency replay/mismatch, cancellation, partial shipment, duplicate shipment lines and rollback.
3. Implement and verify the trusted gateway. Merchant writes must validate the Supabase user JWT and current Workspace membership/role on every request before invoking service-role RPCs.
4. Reconcile stock ledger behavior against existing `finished_lot_reservations` and all other reservation sources.
5. Complete consumer read endpoints and merchant order-state transitions, then test the real Taro client against Staging.

## Deployment boundary

- No Edge Function deployed.
- No Staging or Production SQL executed.
- No Production environment changed.
- No mini-program package uploaded to WeChat.
