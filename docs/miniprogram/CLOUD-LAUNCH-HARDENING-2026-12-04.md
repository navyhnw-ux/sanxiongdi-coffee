# Mini-program cloud launch hardening — 2026-12-04

## Scope

This branch hardens the draft retail transaction boundary and introduces the first Staging-only consumer-commerce schema. It does not claim the mini-program is ready for public launch.

## Implemented on GitHub

- Hardened the draft retail RPCs: active storefront and owner/studio checks, internal SKU scope checks, bounded idempotency values, address-field allowlist, duplicate shipment reservation rejection, and guarded inventory decrements.
- Added `supabase/migrations/20261204022344_mp_consumer_retail_schema.sql` for the isolated consumer-commerce data model.
- Consumer retail records remain separate from B2B `public.orders`.
- Every new consumer table has RLS enabled and direct access revoked from `public`, `anon`, and `authenticated`.
- Payment remains `offline_pending`; no WeChat Pay integration or paid status is enabled.

## Staging execution

The schema migration was applied successfully to Supabase Staging only:

- Project: `threebro-coffee-staging`
- Project ref: `dcxnzyylpzjnalqdpwpt`
- Migration: `mp_consumer_retail_schema`
- Result returned by Supabase: `success: true`

No Production project was targeted. No Production database, Auth, secrets, environment variables, domain, DNS, Vercel deployment, or old `tbcoffee` website was changed.

## Deliberately not done

Per the user's instruction, no test suite, SQL runtime test, concurrency test, or mini-program acceptance test was run in this continuation.

The trusted `mp-gateway` Edge Function has not yet been deployed. No storefront, customer, SKU mapping, inventory, or order seed data was inserted. The mini-program therefore remains fail-closed for durable consumer operations until the gateway and server-side configuration are complete.

## Remaining implementation work

1. Implement the trusted gateway for the existing Vercel BFF route contract.
2. Independently validate custom `mps_` consumer sessions; never treat them as Supabase Auth JWTs.
3. Implement WeChat code exchange server-side without storing or returning `session_key`.
4. Implement consumer address, catalogue, quote, order create/read/cancel, and logistics endpoints.
5. Implement merchant endpoints with Supabase user JWT validation plus current Workspace membership and role checks on every write.
6. Complete and harden RPCs for order lifecycle and shipment tracking before exposing merchant operations.
7. Configure Staging-only server secrets after the gateway source is ready.

## Deployment boundary

- Staging schema migration: applied.
- Staging Edge Function: not deployed yet.
- Production: untouched.
- WeChat Pay: not configured.
- WeChat mini-program upload/release: not performed.

## Production schema rollout — 2026-12-04

After explicit Production authorization, the same consumer schema migration was applied successfully to Production project `ehtorkecueqatwympgsy` (`ap-southeast-1`). This adds the isolated tables only; no production consumer, storefront, catalogue, SKU mapping, stock, or order rows were inserted.

Production readiness inspection found:
- Existing studios: 2.
- Existing products: 0.
- Existing SKUs: 0.
- Existing finished lots: 0.
- Existing Supabase Edge Functions: 0 before gateway implementation.
- Vercel Production environment has Supabase URL and publishable key, but no `MP_CLOUD_GATEWAY_URL`, `WECHAT_APPID`, or `WECHAT_APPSECRET` variables were present in the returned environment list.

Therefore the schema is deployed but the production mini-program is not yet order-capable. Real storefront-to-Workspace binding, menu-to-internal-SKU mapping, released stock, WeChat credentials, and the trusted gateway remain prerequisites. No dummy stock or fake order data was seeded.
