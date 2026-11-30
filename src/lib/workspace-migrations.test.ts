import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 这些断言只读仓库 SQL。没有连接数据库，没有 db push，
 * 也不能当作 Staging 或 Production 已应用。
 */

function readRepo(relativePath: string) {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

function sliceFunction(source: string, signature: string) {
  const from = source.indexOf(signature);
  expect(from).toBeGreaterThanOrEqual(0);
  return source.slice(from);
}

const s6 = readRepo("supabase/migrations/20261129_h1_s6_accept_keep_role.sql");
const s6Rollback = readRepo(
  "supabase/rollbacks/20261129_h1_s6_accept_keep_role.rollback.sql",
);
const historicalAccept = readRepo(
  "supabase/migrations/20261116_r82_accept_studio_invite.sql",
);
const p05 = readRepo(
  "supabase/migrations/20261129_p05_candidate_signup_profile_only.sql",
);
const p05Rollback = readRepo(
  "supabase/rollbacks/20261129_p05_candidate_signup_profile_only.rollback.sql",
);
const historicalSignup = readRepo(
  "supabase/migrations/20261115_studios_members.sql",
);

/** 与 S6 候选相同的角色保留规则，供不执行 SQL 时对照。 */
function retainedAcceptRole(existingRole: string | null, inviteRole: string) {
  return existingRole ?? inviteRole;
}

describe("H1 S6 接受邀请保留既有角色（未对远程执行）", () => {
  const fn = sliceFunction(
    s6,
    "create or replace function public.accept_studio_invite",
  );

  it("冲突时保留既有角色，重复接受回读该角色", () => {
    expect(fn).not.toMatch(/set role = excluded\.role/);
    expect(fn).toMatch(/v_role := v_existing_role/);
    expect(fn).toMatch(/'role', v_existing_role/);
    expect(fn).toMatch(/'role', v_role/);
    expect(fn).toMatch(/v_invite\.studio_id/);
    expect(fn).not.toMatch(/insert into public\.studios/i);
    expect(retainedAcceptRole("owner", "viewer")).toBe("owner");
    expect(retainedAcceptRole(null, "roaster")).toBe("roaster");
  });

  it("历史函数仍覆盖角色；回滚脚本恢复该语义", () => {
    expect(historicalAccept).toMatch(/set role = excluded\.role/);
    expect(s6Rollback).toMatch(/set role = excluded\.role/);
  });
});

describe("P-05 候选（尚未 Staging 验证，不得视为完成）", () => {
  it("候选注册函数只写 profile，显式 create_studio 才建工作室", () => {
    expect(p05).toMatch(/尚未在 Staging 验证/);
    expect(p05).toMatch(/不得视为 P-05 完成/);
    const signup = sliceFunction(
      p05,
      "create or replace function private.handle_new_user",
    ).split("create or replace function public.create_studio")[0] ?? "";
    expect(signup).toMatch(/insert into public\.profiles/i);
    expect(signup).not.toMatch(/insert into public\.studios/i);
    expect(signup).not.toMatch(/insert into public\.studio_members/i);
    const create = sliceFunction(p05, "create or replace function public.create_studio");
    expect(create).toMatch(/insert into public\.studios/i);
    expect(create).toMatch(/insert into public\.studio_members/i);
    expect(create).not.toMatch(/handle_new_user\(\)/);
  });

  it("历史注册触发器仍会建工作室；回滚会恢复该行为", () => {
    const historical = historicalSignup.slice(
      historicalSignup.lastIndexOf(
        "create or replace function private.handle_new_user",
      ),
    );
    expect(historical).toMatch(/insert into public\.studios/i);
    expect(p05Rollback).toMatch(/insert into public\.studios/i);
    expect(p05Rollback).toMatch(/drop function if exists public\.create_studio/i);
  });
});
