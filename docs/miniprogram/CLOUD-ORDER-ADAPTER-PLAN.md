# Mini-program cloud order / inventory / logistics plan (Draft)

Status: design and schema draft only. No hosted database, production service or deployment has been changed.

Baseline: branch codex/consumer-storefront-traceability-ui at 22a8a62.

## 1. Current implementation boundary

The consumer app calls /api/mp/v1. Its gateway is still MpGateway + MpPreviewStore, persisted to .data/mp-sales-preview.json. Vercel serverless disk is temporary and not shared across instances, so this cannot be the production order source.

Existing preview rules worth preserving:
- WeChat openid identity is separate from auth.users and studio_members.
- Address, order, cancellation, order lookup and merchant progress exist only in the preview gateway.
- Prices are recalculated server-side; client-supplied prices are ignored.
- Idempotency, customer isolation and price-change rejection have tests.
- The menu SKU is static and stock is hard-coded as in_stock.
- shipments() currently returns an empty list.
- Payment status is offline_pending only; the system must not show paid.

## 2. Target architecture

Mini-program → Next.js /api/mp/v1 BFF → Supabase Edge Function mp-gateway → PostgreSQL transactions/RPC.

The Edge Function is the trusted boundary for the custom mini-program session:
1. Next.js BFF must not read a database Secret Key and must never send one to the mini-program.
2. The Edge Function hashes the incoming consumer Bearer Token with SHA-256, looks up mp_customer_sessions.token_hash, then checks revoked_at, expiry and account disabled state.
3. The Edge Function uses the Supabase server-side Secret Key available in its runtime. This key bypasses RLS and must remain inside the trusted function runtime.
4. Consumer data tables have RLS enabled and direct anon/authenticated access revoked. Every privileged operation must validate the consumer session. Merchant operations must separately validate the real Supabase user JWT and active membership/role for the target studio.
5. Prefer the current SUPABASE_SECRET_KEYS environment contract rather than adding new usage of the legacy SUPABASE_SERVICE_ROLE_KEY.

Supabase docs currently state that Edge Functions receive SUPABASE_SECRET_KEYS and that Secret Keys bypass RLS and must only be used server-side. Supabase is moving from anon/service_role to publishable/secret keys. Re-check the current docs when implementing the function.

## 3. Data model

Schema draft: supabase/drafts/20261202_mp_cloud_orders_inventory_logistics.sql.

| Table | Purpose |
|---|---|
| mp_storefronts | Public storefront entry point bound to one studio_id |
| mp_catalog_skus | Mini-program SKU → real internal skus.id, retail price and enabled state |
| mp_orders | Retail consumer order, separate from B2B orders |
| mp_order_items | Price and product snapshots, quantity and totals |
| mp_order_reservations | Exact allocation to released finished_lots |
| mp_shipments | Carrier, tracking number, shipment and delivery status |
| mp_shipment_lines | Actual reservation / lot quantities consumed by each shipment |
| mp_customer_addresses | Reuse the identity draft's persistent address table |
| mp_idempotency | Reuse identity draft's idempotency table for address and order writes |

Retail orders must not be forced into B2B public.orders: its customer_id references a studio customer. The two workflows can share actual finished lots and stock movements, but not pretend they have the same customer identity or order lifecycle.

## 4. Inventory invariants

- Only released finished goods are sellable.
- Available quantity = finished_lots.released_bags - finished_lots.reserved_bags.
- Every public SKU must map to a real internal skus.id. Missing, disabled or unmapped SKU is not sellable.
- Order insert, item insert, FIFO lot locks, reserved_bags increments and reservation rows must commit in one PostgreSQL transaction.
- Any shortfall rolls back the entire order; never create an order first and deduct inventory later.
- Cancellation releases only unfulfilled reservation quantities.
- Shipment consumes only that order's exact reservations. In one transaction it decrements on_hand_bags, released_bags and reserved_bags, writes shipment lines and appends finished_lot_movements.
- Do not directly reuse r82_post_shipment for consumer retail: it targets B2B orders / shipment_lines. Audit its reservation linkage and row-level conservation before extracting shared logic.

## 5. API adapter order

| Existing API | Cloud implementation |
|---|---|
| POST auth/wx-login | Edge Function exchanges WeChat identity and writes customer/session records |
| POST auth/refresh, POST auth/logout, GET me | Cloud session hash validation, rotation and revocation |
| GET/POST/PUT/DELETE addresses | Persistent mp_customer_addresses, scoped by account_id |
| GET catalog/products, GET content/home | Enabled storefront SKU mappings |
| POST orders/preview | Real SKU mapping and live available stock |
| POST orders | mp_create_order: atomic order + FIFO reservation |
| GET orders, GET orders/:id | Read only own customer_account_id |
| POST orders/:id/cancel | mp_cancel_order: atomic release of unfulfilled reservation |
| Merchant confirmation / roast progress | Verify Supabase user, active membership, studio_id and role |
| Merchant shipment / consumer logistics | mp_post_shipment, tracking update and read-only shipment query |

Every address, order and shipment query must authenticate the consumer session and constrain by customer_account_id in the database query. An order ID alone is never authorization.

## 6. Explicitly deferred

- WeChat Pay: no merchant number, API v3 key or platform certificate has been configured in this work. Signature verification, callback idempotency, refunds and reconciliation are not implemented. Keep payment_status=offline_pending; do not add paid.
- Carrier polling: first support merchant entry of carrier and tracking number plus consumer status synchronization. Automatic polling requires a carrier integration and shipment event history.
- Traceability: this work does not claim the anonymous trace API or QR issuance is complete.
- Preview data migration: .data demo orders must not be imported as real customer sales.

## 7. Acceptance gates

1. Two concurrent orders compete for the last finished bag: exactly one succeeds.
2. Same idempotency key + same request creates one order/reservation set; same key + changed body rejects.
3. Missing/disabled SKU mapping or insufficient stock leaves no partial order, item, reservation or movement.
4. Customer A cannot read/cancel Customer B's orders, addresses or shipments.
5. Cancellation releases only unfulfilled stock; replay never releases twice.
6. Partial shipments across multiple parcels preserve reservation and stock conservation.
7. Merchant writes verify Supabase user, active membership, studio_id and role; consumer tokens never authorize merchant operations.
8. CI covers Edge Function, Postgres RPC, route contracts and concurrent inventory tests.
9. No hosted SQL / db push until local and Staging validation plus explicit approval.

## 8. Delivery status

This first slice records the schema model and implementation contract only. It does not rename preview storage as cloud storage and does not change a hosted database. The next code slice should implement Edge Function session validation + persistent addresses, then atomic order creation + FIFO reservation. Cancellation, shipment and logistics follow. WeChat Pay remains a separate phase.


## Identity hardening update — 2026-12-02

The identity schema draft now includes two trusted-server RPC contracts:

- `mp_set_default_customer_address(account_id, address_id)`: locks the owning consumer account row, verifies the address belongs to that account, clears the previous default, and sets exactly one default in one transaction. A partial unique index on `mp_customer_addresses(account_id) WHERE is_default` is the final integrity guard.
- `mp_rotate_customer_session(old_refresh_hash, new_token_hash, new_refresh_hash)`: rotates both hashes in one UPDATE, derives the 2-hour / 30-day expiry windows in PostgreSQL, and returns no row when the old refresh token is expired, revoked, already rotated, or its account is disabled. Concurrent refresh attempts using one old token can therefore succeed at most once.

Both functions revoke execution from `PUBLIC`, `anon`, and `authenticated`, and grant execution only to `service_role`. They are SECURITY DEFINER functions in `public`; before Staging, verify their owner, fixed search_path, grants, and behavior with Supabase database advisors. Do not expose these RPCs directly to browser clients.

Important limitations remain:

1. The SQL is still a draft, not an applied migration. Exact column types and schema compatibility have not been verified against the live Staging database.
2. The existing Next.js routes still call `MpPreviewStore`; this change does not make login, refresh, or address persistence cloud-backed.
3. The Edge Function gateway has not yet been implemented or deployed. Do not add production credentials or switch routes until the Staging schema and gateway authorization tests exist.
4. Address create/update/delete still need a complete server-side idempotency design. Default-address writes must call the RPC above rather than emulate it with separate REST updates.
5. The current identity draft deliberately stores only token hashes. Never persist the raw consumer access/refresh tokens or WeChat `session_key`.

Next implementation gate: validate the identity draft against the exact Staging schema, then implement the trusted Edge Function adapter and route-level tests. No production database or deployment action is authorized by this document.

## Local ledger and still-unapplied RPCs — 2026-12-02

The BFF now chooses one persistence mode:

- Production, `MP_ALLOW_EPHEMERAL_PERSISTENCE=0`, or an already configured Supabase studio without `MP_CLOUD_GATEWAY_URL`: identity, address, and order writes return HTTP 503. Preview files are not used.
- Non-production without Supabase: `RetailLedger` stores consumer accounts, addresses, explicit menu-to-SKU bindings, reservations, and shipments in the same SQLite database as finished lots. Merchant progress does not deduct stock; shipment posting does.
- `MP_CLOUD_GATEWAY_URL` must be HTTPS and must not embed credentials. The BFF forwards to it and does not fall back to SQLite when the gateway fails.

`supabase/drafts/20261202_mp_retail_rpcs.sql` adds the address, bind, order, cancel, and shipment functions. It has not been applied. WeChat Pay remains offline_pending. Operator steps are in `docs/miniprogram/RETAIL-OPERATOR-NOTES.md`.


## Production fail-closed guard — 2026-12-02

Until the cloud identity/order adapter is implemented, Next.js routes backed by `MpPreviewStore` must not accept writes as if they were durable production data. A shared `previewPersistenceUnavailable()` guard now returns HTTP 503 with `CLOUD_STORAGE_REQUIRED` in production (and when `MP_ALLOW_EPHEMERAL_PERSISTENCE=0` in any environment).

The guard currently covers:
- WeChat login, preview login, session refresh, logout, and `/me`;
- address list/create/update/delete;
- consumer order creation and cancellation.

Public catalog and quote/preview reads remain available. This is an interim safety barrier, not cloud integration: production identity/address/order operations remain unavailable until the Edge Function-backed adapter is implemented and Staging-verified. Do not remove the guard merely to restore the preview routes; replace it with the cloud adapter first.

A unit test covers production 503 behavior, non-production preview allowance, and explicit local disablement.
