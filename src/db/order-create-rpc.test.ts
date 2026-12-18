import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("replays one order after a lost response, rejects changed payload and rolls back failed receipts", async () => {
  const db = new PGlite();
  const studio = "11111111-1111-4111-8111-111111111111";
  const other = "33333333-3333-4333-8333-333333333333";
  const owner = "22222222-2222-4222-8222-222222222222";
  const migration = (name: string) => readFileSync(`supabase/migrations/${name}`, "utf8");
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema private;
      create schema auth;
      create function auth.uid() returns uuid language sql as
        $$select nullif(current_setting('test.user', true), '')::uuid$$;
      create function private.has_studio_role(s uuid, r text[]) returns boolean language sql as
        $$select s = '${studio}'::uuid and auth.uid() = '${owner}'::uuid$$;
      create table public.studios (id uuid primary key);
      insert into public.studios values ('${studio}'), ('${other}');
      create table public.skus (id text primary key, studio_id uuid, owner_id uuid);
      create table public.finished_lots (id text primary key);
      create table public.locations (id text primary key);
      create table public.audit_logs (id text primary key, studio_id uuid, owner_id uuid, action text,
        entity_type text, entity_id text, details_json jsonb, created_at timestamptz,
        check (coalesce(details_json->>'code', '') <> ''));
    `);
    const orders = migration("20261115_sprint6_orders.sql").split("CREATE TABLE IF NOT EXISTS finished_lot_reservations")[0];
    await db.exec(orders);
    await db.exec(`
      alter table customers add column studio_id uuid;
      alter table orders add column studio_id uuid;
      alter table order_items add column studio_id uuid;
      insert into customers (id, studio_id, owner_id, code, name) values ('customer','${studio}','${owner}','C','Synthetic');
      insert into skus values ('sku','${studio}','${owner}'), ('foreign-sku','${other}','${owner}');
      select set_config('test.user','${owner}',false);
    `);
    const helpers = migration("20261116_r82_inventory_rpc.sql");
    await db.exec(helpers.slice(helpers.indexOf("create table if not exists public.studio_rpc_idempotency"), helpers.indexOf("create or replace function private.r82_lock_balance")));
    await db.exec(migration("20261207152720_studio_order_create_idempotency.sql"));
    const payload = { idempotencyKey: "test-request-01", customerId: "customer", items: [{ skuId: "sku", quantityBags: 2 }] };
    const create = (value: unknown, scope = studio) => db.query("select public.r82_create_order_draft($1, $2) as result", [scope, value]);
    await db.exec("set role anon");
    await expect(create(payload)).rejects.toThrow(/permission denied/);
    await db.exec("set role authenticated");
    await expect(create(payload, other)).rejects.toThrow(/FORBIDDEN/);
    await expect(create({ ...payload, items: [{ skuId: "foreign-sku", quantityBags: 2 }] })).rejects.toThrow(/NOT_FOUND/);
    await db.exec("reset role");
    await db.exec("alter table public.audit_logs add constraint force_abort check (false)");
    await expect(create(payload)).rejects.toThrow(/force_abort/);
    await db.exec("alter table public.audit_logs drop constraint force_abort");
    expect((await db.query("select count(*)::int as count from public.orders")).rows).toEqual([{ count: 0 }]);
    expect((await db.query("select count(*)::int as count from public.studio_rpc_idempotency")).rows).toEqual([{ count: 0 }]);
    const first = await create(payload);
    expect(first.rows).toEqual((await create(payload)).rows);
    await expect(create({ ...payload, items: [{ skuId: "sku", quantityBags: 3 }] })).rejects.toThrow(/CONFLICT_IDEMPOTENCY_KEY/);
    expect((await db.query("select count(*)::int as count from public.orders")).rows).toEqual([{ count: 1 }]);
    expect((await db.query("select count(*)::int as count from public.order_items")).rows).toEqual([{ count: 1 }]);
  } finally {
    await db.close();
  }
}, 60000);
