// Disposable local PostgreSQL only. Install pg in a scratch directory and set NODE_PATH.
// Usage: node scripts/check-first-receipt.mjs /absolute/unix/socket/directory port
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const { Client } = createRequire(import.meta.url)("pg");
const [host, port] = process.argv.slice(2);
assert(host?.startsWith("/") && /^\d+$/.test(port));
const sql = (file) =>
  readFileSync("supabase/migrations/" + file + ".sql", "utf8");
const between = (text, start, end) => {
  const i = text.indexOf(start),
    j = text.indexOf(end, i + 1);
  assert(i >= 0 && j > i);
  return text.slice(i, j);
};
const studio = randomUUID(),
  owner = randomUUID(),
  other = randomUUID();
const db = "test_" + randomUUID().replaceAll("-", "");
async function connect(database) {
  const c = new Client({
    database,
    host,
    port: Number(port),
    statement_timeout: 6000,
  });
  await c.connect();
  return c;
}
async function run() {
  const admin = await connect("postgres");
  await admin.query("create database " + db + " template template0");
  const clients = [];
  try {
    for (let i = 0; i < 3; i++) clients.push(await connect(db));
    const [a, b, c] = clients;
    const base = sql("20261114_sprint1_inventory"),
      rpc = sql("20261116_r82_inventory_rpc"),
      staff = sql("20261227161903_atomic_staff_receipt_roast_issue");
    // Minimal tenancy fixture; not a substitute for hosted Auth or RLS testing.
    await c.query(`
 create schema auth;create schema private;
 create function auth.uid() returns uuid language sql as $$ select current_setting('test.actor')::uuid $$;
 create function private.has_studio_role(uuid,text[]) returns boolean language sql as $$
 select $1='${studio}'::uuid and auth.uid()='${owner}'::uuid and 'manager'=any($2) $$;
 create table studios(id uuid primary key);
 insert into studios values ('${studio}');
 create table green_bean_lots(id text primary key,studio_id uuid,owner_id uuid);
 create table locations(like green_bean_lots including all);
 insert into green_bean_lots values('lot','${studio}','${owner}'),('foreign','${other}','${owner}');
 insert into locations values('loc','${studio}','${owner}');
 ${between(base, "create table if not exists inventory_documents", "create index if not exists inventory_movements_lot_idx")}
 create table audit_logs(id text primary key,studio_id uuid,owner_id uuid,action text,entity_type text,entity_id text,details_json jsonb);
 ${["inventory_documents", "inventory_document_lines", "inventory_balances", "inventory_movements"].map((t) => "alter table " + t + " add column studio_id uuid not null;").join("\n")}
 ${between(rpc, "create table if not exists public.studio_rpc_idempotency", "create or replace function public.r82_reverse_goods_receipt")}
 ${between(staff, "create or replace function private.create_goods_receipt_v1", "create or replace function private.issue_roast_batch_v1")}
 ${between(staff, "create or replace function public.r82_create_goods_receipt", "create or replace function public.r82_issue_roast_batch")}
 `);
    const definition = async () =>
      (await c.query("select pg_get_functiondef('private.r82_lock_balance(uuid,text,text,uuid)'::regprocedure) as body")).rows[0].body;
    const original = await definition();
    if (!process.argv.includes("--baseline"))
      await c.query(sql("20261229160000_first_receipt_balance_lock"));
    for (const client of clients)
      await client.query("select set_config('test.actor',$1,false)", [owner]);
    const post = (client, key, qty = 100, lot = "lot") =>
      client
        .query("select public.r82_create_goods_receipt($1,$2) as result", [
          studio,
          {
            idempotencyKey: key,
            action: "draft_and_post",
            lines: [
              {
                greenBeanLotId: lot,
                locationId: "loc",
                quantityGrams: qty,
                qualityStatus: "pending",
              },
            ],
          },
        ])
        .then((r) => r.rows[0].result);
    await a.query("begin");
    const first = await post(a, "receipt-A");
    const racing = post(b, "receipt-B", 200).catch((e) => e);
    // Confirm actual lock contention before releasing the first transaction.
    for (let i = 0; ; i++) {
      const check = await c.query(
        "select $1=any(pg_blocking_pids($2)) as blocked",
        [a.processID, b.processID],
      );
      if (check.rows[0].blocked) break;
      assert(i < 100, "No concurrent wait observed");
      await new Promise((r) => setTimeout(r, 10));
    }
    await a.query("commit");
    const second = await racing;
    if (second instanceof Error) throw second;
    assert.notEqual(first.documentId, second.documentId);
    assert.equal((await post(a, "receipt-A")).documentId, first.documentId);
    const duplicates = await Promise.all([
      post(a, "receipt-C"),
      post(b, "receipt-C"),
    ]);
    assert.equal(duplicates[0].documentId, duplicates[1].documentId);
    await assert.rejects(post(b, "receipt-A", 101), /CONFLICT_IDEMPOTENCY_KEY/);
    await assert.rejects(post(b, "receipt-D", 100, "foreign"), /NOT_FOUND/);
    await b.query("select set_config('test.actor',$1,false)", [other]);
    await assert.rejects(post(b, "receipt-A"), /FORBIDDEN/);
    const balances = () => c.query(`select on_hand_grams,pending_qty,
 (select count(*)::int from inventory_documents) docs,
 (select count(*)::int from inventory_movements) movements,
 (select sum(quantity_grams)::int from inventory_movements) grams,
 (select count(*)::int from audit_logs) audits from inventory_balances order by location_id`);
    const result = await balances();
    assert.deepEqual(result.rows, [
      {
        on_hand_grams: 400,
        pending_qty: 400,
        docs: 3,
        movements: 3,
        grams: 400,
        audits: 6,
      },
    ]);
    // Same lot on two floors. A bad second line must never post the first.
    await c.query("insert into locations values ('floor1',$1,$2),('outside',$3,$2)", [studio, owner, other]);
    const split = (locationId, key = "receipt-split") => a.query(
      "select public.r82_create_goods_receipt($1,$2) as result",
      [studio, { idempotencyKey: key, action: "draft_and_post", lines: [
        { greenBeanLotId: "lot", locationId: "loc", quantityGrams: 80, qualityStatus: "pending" },
        { greenBeanLotId: "lot", locationId, quantityGrams: 20, qualityStatus: "pending" },
      ] }],
    );
    await assert.rejects(split("outside"), /NOT_FOUND/);
    assert.deepEqual((await balances()).rows, result.rows);
    const receipt = await split("floor1");
    const replay = await split("floor1");
    assert.equal(replay.rows[0].result.documentId, receipt.rows[0].result.documentId);
    await assert.rejects(split("loc"), /CONFLICT_IDEMPOTENCY_KEY/);
    const floors = async () => (await c.query(`
      select b.location_id, b.on_hand_grams, b.pending_qty, sum(m.quantity_grams)::int grams,
             count(*)::int movements
        from inventory_balances b join inventory_movements m
          using(studio_id,owner_id,green_bean_lot_id,location_id)
       group by b.location_id,b.on_hand_grams,b.pending_qty order by b.location_id
    `)).rows;
    const expected = [
      { location_id: "floor1", on_hand_grams: 20, pending_qty: 20, grams: 20, movements: 1 },
      { location_id: "loc", on_hand_grams: 480, pending_qty: 480, grams: 480, movements: 4 },
    ];
    assert.deepEqual(await floors(), expected);
    const snapshot = (await balances()).rows;
    assert.equal(snapshot.length, 2);
    assert.equal(snapshot[0].docs, 4);
    assert.equal(snapshot[0].audits, 8);
    await c.query(between(rpc, "create or replace function private.r82_lock_balance(", "create or replace function private.r82_apply_green_mutation("));
    assert.equal(await definition(), original);
    assert.deepEqual((await balances()).rows, snapshot);
    assert.deepEqual(await floors(), expected);
    console.log("PASS including rollback", expected);
  } finally {
    await Promise.all(clients.map((c) => c.end()));
    await admin.query("drop database " + db);
    await admin.end();
  }
}
run().catch((e) => {
  console.error(e.code, e.message);
  process.exitCode = 1;
});
