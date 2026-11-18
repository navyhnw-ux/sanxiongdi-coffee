import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("R8.2 migrations（仅仓库文件，不 apply 线上）", () => {
  it("accept_studio_invite RPC 以 SECURITY DEFINER 写入成员并标记邀请", () => {
    const sql = readFileSync(
      resolve(
        process.cwd(),
        "supabase/migrations/20261116_r82_accept_studio_invite.sql",
      ),
      "utf8",
    );
    expect(sql).toMatch(/create or replace function public\.accept_studio_invite/i);
    expect(sql).toMatch(/security definer/i);
    expect(sql).toMatch(/insert into public\.studio_members/i);
    expect(sql).toMatch(/accepted_at/i);
    expect(sql).toMatch(/grant execute[^\n]+authenticated/i);
  });

  it("库存 RPC 方案文档声明 Postgres 为云端写路径裁决者", () => {
    const md = readFileSync(
      resolve(process.cwd(), "docs/r82-inventory-rpc.md"),
      "utf8",
    );
    expect(md).toMatch(/Postgres/i);
    expect(md).toMatch(/RPC/);
    expect(md).toMatch(/inventory_balances/);
    expect(md).toMatch(/不在本轮对线上 apply/i);
  });
});
