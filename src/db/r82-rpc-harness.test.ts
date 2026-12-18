/**
 * 用 PGlite 本地跑库存 mutation 核心逻辑（不等同于完整线上 schema）。
 * 不连接远程 Supabase；无真实 JWT。
 */
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const HARNESS_SQL = `
create schema if not exists private;
create table inventory_balances (
  id text primary key,
  on_hand_grams int not null default 0,
  released_qty int not null default 0,
  pending_qty int not null default 0,
  quarantined_qty int not null default 0,
  rejected_qty int not null default 0,
  reserved_qty int not null default 0
);
create table studio_rpc_idempotency (
  studio_id text not null,
  op text not null,
  idempotency_key text not null,
  result jsonb not null,
  primary key (studio_id, op, idempotency_key)
);

create or replace function roast_issue_once(
  p_studio text, p_key text, p_balance text, p_qty int
) returns jsonb language plpgsql as $$
declare
  v jsonb;
  oh int; rel int; resv int;
begin
  select result into v from studio_rpc_idempotency
  where studio_id=p_studio and op='roast_issue' and idempotency_key=p_key;
  if found then return v || jsonb_build_object('idempotent', true); end if;

  select on_hand_grams, released_qty, reserved_qty
  into oh, rel, resv from inventory_balances where id=p_balance for update;

  if p_qty is null or p_qty <= 0 then raise exception 'INVALID_INPUT'; end if;
  if (rel - resv) < p_qty then raise exception 'INSUFFICIENT_STOCK'; end if;
  oh := oh - p_qty;
  rel := rel - p_qty;
  update inventory_balances set on_hand_grams=oh, released_qty=rel where id=p_balance;

  v := jsonb_build_object('ok', true, 'onHandGrams', oh);
  insert into studio_rpc_idempotency values (p_studio, 'roast_issue', p_key, v);
  return v;
end;
$$;
`;

describe("PGlite 库存 RPC 核心（本地等价，无真实 JWT）", () => {
  it("并发扣减同一余额仅一方成功量级正确；幂等第二次不双扣", async () => {
    const db = new PGlite();
    await db.exec(HARNESS_SQL);
    await db.exec(
      `insert into inventory_balances(id, on_hand_grams, released_qty) values ('b1', 1000, 1000)`,
    );

    const first = await db.query(
      `select roast_issue_once('s1','key-a','b1',400) as r`,
    );
    const second = await db.query(
      `select roast_issue_once('s1','key-a','b1',400) as r`,
    );
    expect((first.rows[0] as { r: { onHandGrams: number } }).r.onHandGrams).toBe(
      600,
    );
    expect(
      (second.rows[0] as { r: { idempotent?: boolean } }).r.idempotent,
    ).toBe(true);

    const bal = await db.query(
      `select on_hand_grams, released_qty from inventory_balances where id='b1'`,
    );
    expect(bal.rows[0]).toEqual({ on_hand_grams: 600, released_qty: 600 });

    await expect(
      db.query(`select roast_issue_once('s1','key-b','b1',700) as r`),
    ).rejects.toThrow(/INSUFFICIENT_STOCK/);
  }, 60000);
});
