# Mini-program cloud implementation readiness — 2026-12-04

## Scope and safety

Read-only audit of GitHub `main` at `943099c7e6adf6788f6628c9ae8cf8f4c87543a9`, Supabase Staging project `dcxnzyylpzjnalqdpwpt`, and Supabase Production project `ehtorkecueqatwympgsy`.

This report does not apply SQL, deploy Edge Functions, change Auth, modify environment variables, or alter Production. The old `tbcoffee` website is out of scope.

## Verified current state

### Application

- The WeChat mini-program calls the Next.js BFF under `/api/mp/v1`; it does not connect directly to Supabase and does not contain the WeChat AppSecret.
- The BFF selects one of three modes: local SQLite for non-production development, HTTPS cloud gateway when configured, or fail-closed HTTP 503 when durable storage is required but no gateway is configured.
- Production does not fall back to ephemeral preview-file storage.
- Consumer requests can be forwarded to `MP_CLOUD_GATEWAY_URL`; merchant-side mini-program order/catalog routes still return `CLOUD_MERCHANT_GATEWAY_REQUIRED` rather than writing to local preview storage.
- The mini-program UI and catalogue remain a preview. The official menu identifiers are not internal `skus.id` values; a verified storefront-to-internal-SKU mapping is required before an item is sellable.
- WeChat Pay remains unconfigured. Orders must remain `offline_pending`; no paid state may be fabricated.
- Consumer trace UI exists, but anonymous trace lookup, QR issuance, publishing review, anti-enumeration and rate limiting are not complete. Do not print production QR codes or claim traceability is live.

### Supabase Staging database

Read-only inspection returned:

- 54 public tables.
- 17 recorded migrations, through `r82_inventory_rpc`.
- No `mp_*` tables are present.
- The mini-program identity, storefront, SKU mapping, retail order, reservation and shipment SQL files remain under `supabase/drafts/`; they are not applied migrations.

### Edge Functions

The Edge Function list is empty in both Staging and Production. The planned `mp-gateway` function has not been deployed.

## Required implementation order

### Gate 0 — schema compatibility review

Before creating executable migrations, compare every draft column, type, foreign key, constraint, index and RPC against the actual Staging schema. In particular verify:

- `skus.id`, `products.id`, `finished_lots.id` types and their `studio_id` / `owner_id` relationships.
- Finished-lot stock partition invariants and existing movement conventions.
- All referenced idempotency columns and uniqueness scopes.
- Storefront, customer-account, SKU mapping and lot ownership consistency.

Do not treat the committed migration files as proof that the hosted Staging schema is identical.

### Gate 1 — executable schema, Staging only

Convert the reviewed drafts into ordered migrations using the repository's Supabase CLI workflow. Keep consumer retail tables separate from B2B `public.orders`.

Required invariants:

- Only released finished goods can be reserved.
- Available stock is `released_bags - reserved_bags`.
- Order creation and FIFO reservation are one transaction.
- Cancellation releases only unfulfilled reservations.
- Shipment consumes only reservation rows attached to the relevant order item.
- Shipment posting updates stock partitions and appends movement records atomically.
- Default-address changes and refresh-token rotation are single-transaction operations.
- SECURITY DEFINER functions use a fixed search path and explicit grants; no consumer RPC is directly executable by `anon` or `authenticated`.

Do not apply any draft SQL to Production.

### Gate 2 — consumer Edge Function

Implement and test `mp-gateway` with:

- SHA-256 hashes only for stored consumer access/refresh tokens.
- Independent validation of the custom mini-program Bearer token, expiry, revocation and disabled account state.
- WeChat `code2session` on the trusted server only; never persist or return `session_key`.
- Server-side Supabase Secret Key only inside the Edge Function runtime.
- No consumer access to merchant operations.
- Strict input validation, rate limiting, idempotency and customer ownership checks.

Supabase's current API-key migration guidance says new Edge Functions receive `SUPABASE_SECRET_KEYS` as a JSON dictionary. Parse the dictionary and select the configured key; do not assume it is a plain string or add new dependencies on the legacy `SUPABASE_SERVICE_ROLE_KEY`. Secret keys bypass RLS and must never reach the browser or mini-program.

### Gate 3 — connect the BFF and consumer flows

Implement in this order:

1. WeChat login, session refresh and logout.
2. Persistent addresses, including atomic default-address changes.
3. Live catalogue and merchant-managed SKU mapping.
4. Server-priced order preview.
5. Atomic order creation and FIFO reservations.
6. Customer-scoped order reads and cancellation.
7. Merchant confirmation/progress with real Supabase user JWT, active Workspace membership, `studio_id` and role checks.
8. Partial shipment and consumer logistics timeline.

The existing `r82_post_shipment` RPC is not a safe consumer-retail primitive: it does not bind decrements to the exact order reservation. Do not reuse it for retail shipments.

### Gate 4 — Staging acceptance

Use synthetic customers and stock only. Required tests include:

- Two concurrent orders competing for the last bag: exactly one succeeds.
- Idempotency replay creates one order; changed body under the same key rejects.
- Missing/disabled SKU mapping or insufficient stock creates no partial rows or movements.
- Customer A cannot read or cancel Customer B's orders, addresses or shipments.
- Cancellation replay cannot release stock twice.
- Partial shipments across multiple parcels preserve reservation and stock conservation.
- Merchant writes require an authenticated Workspace member with the required role.
- Edge Function, RPC, route contract, RLS and concurrency tests pass.

Only after these checks should a separate Production rollout plan be prepared for explicit approval.

## Explicitly not authorized by this report

- No hosted SQL or migration execution.
- No Edge Function deployment.
- No Production Auth, environment variable, key, domain or DNS changes.
- No WeChat Pay activation.
- No Production customer data or real inventory entry.
- No changes to the old `tbcoffee` website.

## Source files reviewed

- `apps/miniprogram/README.md`
- `apps/miniprogram/src/services/api.ts`
- `apps/miniprogram/src/pages/checkout/index.tsx`
- `src/app/api/mp/v1/*`
- `src/services/mp/consumer-backend.ts`
- `src/services/mp/retail-ledger.ts`
- `docs/miniprogram/CLOUD-ORDER-ADAPTER-PLAN.md`
- `docs/miniprogram/SCHEMA-AND-RPC-REVIEW.md`
- `docs/miniprogram/RETAIL-OPERATOR-NOTES.md`
- `supabase/drafts/20261201_mp_consumer_identity.sql`
- `supabase/drafts/20261202_mp_cloud_orders_inventory_logistics.sql`
- `supabase/drafts/20261202_mp_retail_rpcs.sql`


## Additional Staging schema facts verified

The live Staging schema confirms the following types and relationships:

- `public.products.id` and `public.skus.id` are `text`; both carry non-null `owner_id uuid` and nullable `studio_id uuid`.
- `public.skus.product_id` is `text`; `net_weight_grams` is `integer`; `unit_label` is `text`.
- `public.finished_lots.id` and `sku_id` are `text`; `owner_id uuid` is non-null and `studio_id uuid` is nullable.
- Finished-lot stock columns are present: `on_hand_bags`, `pending_bags`, `released_bags`, `rejected_bags`, `quarantined_bags`, and `reserved_bags`.
- `public.finished_lot_movements` requires `owner_id`, `finished_lot_id`, `movement_type`, `direction`, `quantity_bags`, `quality_status`, `balance_after_on_hand`, and `balance_after_reserved`; `studio_id` is nullable.
- Existing `public.finished_lot_reservations.order_id` and `order_item_id` reference B2B `public.orders` and `public.order_items`. Consumer retail reservations must therefore remain in separate `mp_order_reservations` rows, as planned.

These facts validate the identifier types used by the draft at a high level, but do not validate the draft SQL as executable. Owner/studio consistency, constraints, grants, function semantics and all draft foreign keys still require a full review against Staging before migration generation.


## Launch-blocking review of the current SQL drafts

A second pass over the full SQL drafts found issues that must be fixed before these drafts can become executable migrations:

1. **Merchant authorization is not encoded in the shipment RPC.** `mp_post_retail_shipment(jsonb)` accepts caller-supplied `studioId` and `ownerId`; EXECUTE is granted to `service_role`. The trusted gateway must validate the caller's Supabase JWT, active Workspace membership, tenant/studio scope and allowed merchant role before invoking it. Prefer deriving scope server-side rather than trusting client-supplied identifiers. Add negative tests for non-member, wrong-Workspace and insufficient-role calls.
2. **Order creation must validate the active storefront and all scope links inside the transaction.** The current RPC validates the customer account scope but should explicitly verify that the storefront is active and maps to the same `studio_id` and `owner_id`, and verify that the SKU mapping belongs to that storefront and points to a SKU in the same studio/owner. Do not rely only on the Edge Function.
3. **Catalog price source is duplicated.** The mapping table stores `price_minor`, while the order RPC joins the official menu and checks equality. Define one authoritative pricing policy and make both catalog reads and order writes use that same source; price changes must be versioned or surfaced as a price-changed response.
4. **Shipment validation needs stronger invariants.** Validate non-empty idempotency key and request hash, reject empty shipment lines, reject duplicate reservation IDs in one payload or normalize them before processing, and verify every reservation/order item/lot belongs to the same order, studio and owner. Ensure shipped totals cannot exceed ordered quantity even if data is malformed.
5. **Reservation and lot consistency must be asserted.** Before decrementing stock, verify `reserved_bags >= quantity`, `on_hand_bags >= quantity`, and `released_bags >= quantity`; use guarded updates and assert exactly one row changed. Add a reconciliation query for `reserved_bags` versus outstanding retail and existing reservation sources so retail reservations do not collide with other reservation workflows.
6. **Address snapshot should be explicit.** The order currently serializes the entire address row with `to_jsonb(a)`. Store only the shipping fields needed for fulfillment; do not include internal account linkage or unnecessary personal metadata.
7. **Order code uniqueness can collide.** The code currently uses a short random suffix. Keep the unique constraint and add a bounded retry or use a sufficiently large collision-resistant suffix; test collision handling.
8. **State transition coverage is incomplete.** The draft creates and cancels orders and posts shipments, but merchant confirm/preparing/completed transitions, tracking updates and consumer completion/read endpoints need a complete authorized contract before launch.

## Launch gates (updated)

- Do not convert the drafts into production migrations until items 1–8 are resolved and reviewed.
- Implement the gateway so consumer identity tokens are validated independently from Supabase Auth; never trust an account, owner, studio or storefront ID supplied by the mini-program.
- Merchant endpoints must validate the Supabase user JWT and current Workspace membership on every write.
- Add SQL integration tests for concurrency, rollback, idempotency replay/mismatch, wrong tenant, wrong customer, disabled account, inactive storefront, SKU remapping, stock underflow, partial shipments and duplicate tracking/idempotency keys.
- Staging must contain synthetic workspaces, customers, SKUs, lots and inventory only. No real customer PII or live inventory until the Staging acceptance report is approved.


## Staging read-only recheck — 2026-12-04 10:xx +08:00

Project identity was confirmed from the saved project context: `threebro-coffee-staging` / `dcxnzyylpzjnalqdpwpt`. This section records read-only observations only.

### Cloud gateway implementation status

- The current mini-program client calls the Vercel app API at `/api/mp/v1/*`.
- The Vercel API routes forward consumer operations to `MP_CLOUD_GATEWAY_URL` when configured.
- The repository currently contains the forwarding adapter and fail-closed behavior, but no implementation of the remote gateway service itself.
- Staging currently reports **zero deployed Supabase Edge Functions**.
- Staging currently has **zero `mp_*` consumer-commerce tables**. Its 54 public tables are the existing Coffee OS operational / SaaS schema; no consumer identity, storefront, retail order or retail shipment schema is installed.
- Therefore, setting `MP_CLOUD_GATEWAY_URL` alone cannot complete the cloud order flow. The target gateway must first exist, be authenticated, and implement every forwarded route.

### Staging advisor snapshot

The read-only Supabase Security Advisor currently reports:

- 16 `SECURITY DEFINER` functions executable by `authenticated`, including `accept_studio_invite`, the R8.2 inventory/production RPC family, and `rls_auto_enable`.
- One informational `RLS Enabled No Policy` finding on `public.studio_rpc_idempotency`.
- Performance Advisor reports two unindexed foreign keys (`studio_invites.invited_by`, `studios.created_by`) and 129 unused-index notices.

The 16 callable SECURITY DEFINER findings are pre-existing Staging findings, not created by the mini-program drafts. They require a separate function-by-function authorization review; do not blanket-revoke functions that the existing app legitimately uses. The mini-program rollout must not increase the exposed RPC surface.

### Architecture decision required before implementation

The repository's current contract is a remote HTTPS consumer gateway behind the Vercel API proxy. An implementation may use a Supabase Edge Function as that gateway, but this must be an explicit decision and must include:

- A function route matching the existing forwarded paths (`/auth/wx-login`, `/auth/refresh`, `/catalog/products`, `/orders`, etc.).
- Explicit platform API-key forwarding from the server proxy where required; never expose a Supabase secret/service-role key to the mini-program.
- A deliberate JWT setting: the consumer uses the app's own `mps_` session, not a Supabase Auth user JWT, so the gateway must authenticate the consumer session itself. Do not rely on Supabase's platform JWT check to validate the custom consumer token.
- Server-only WeChat AppSecret and Supabase service credentials.
- Server-derived owner/studio/storefront scope, independent consumer-session validation, rate limits and idempotency.
- SQL RPC execute grants restricted to the trusted gateway execution role; no direct client execution.

### Current go/no-go

**NO-GO for mini-program cloud order pilot.** The Vercel adapter is present, but the target gateway, schema and deployed functions are absent from Staging. This is a verified implementation gap, not a DNS or mini-program UI issue.

No Staging or Production writes were performed in this recheck. The user's existing authorization remains read-only for Supabase Staging; schema changes, migrations, Edge Function deployments and Production changes require separate explicit approval.
