import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const actors = {
  manager: "10000000-0000-4000-8000-000000000005",
  owner: "10000000-0000-4000-8000-000000000001",
  member: "10000000-0000-4000-8000-000000000002",
  outsider: "10000000-0000-4000-8000-000000000003",
  admin: "10000000-0000-4000-8000-000000000004",
};
const studio = "20000000-0000-4000-8000-000000000001";
const secondStudio = "20000000-0000-4000-8000-000000000002";
const hash = "a".repeat(64);
const old = readFileSync("supabase/migrations/20261115_studios_members.sql", "utf8");
const sql = readFileSync("supabase/migrations/20261208130428_authentication_v2.sql", "utf8");

const billing = readFileSync("supabase/migrations/20261210073650_workspace_membership.sql", "utf8");

const base = `
create role anon;
create role authenticated;
create schema auth;
create schema private;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz,
  banned_until timestamptz, created_at timestamptz default now());
create table auth.sessions(id uuid primary key, user_id uuid references auth.users(id),
  created_at timestamptz default now(), user_agent text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select jsonb_build_object('session_id', nullif(current_setting('request.jwt.claim.session', true), ''));
$$;
grant usage on schema auth to authenticated;
create table public.profiles(id uuid primary key references auth.users(id), display_name text, studio_name text,
  created_at timestamptz default now(), updated_at timestamptz default now());
${old.slice(old.indexOf("create table if not exists public.studios"), old.indexOf("-- ========== Add studio_id columns"))}
alter table public.studios enable row level security;
alter table public.studio_members enable row level security;
alter table public.studio_invites enable row level security;
grant select, insert, update, delete on public.studios, public.studio_members, public.studio_invites to authenticated;
${old.slice(old.indexOf("-- studios\n"), old.indexOf("-- profiles (self)"))}
create function private.h1_guard_membership() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' and new.role = 'owner' and auth.uid() is not null then
    raise exception 'OWNER_REQUIRED';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger h1_membership_guard before insert or update or delete on public.studio_members
for each row execute function private.h1_guard_membership();
create function private.h1_guard_invite() returns trigger language plpgsql as $$
begin
  if new.token_hash is distinct from old.token_hash then raise exception 'INVITE_BINDING_IMMUTABLE'; end if;
  return new;
end;
$$;
create trigger h1_invite_guard before update on public.studio_invites
for each row execute function private.h1_guard_invite();
create table public.locations(id text primary key, owner_id uuid, studio_id uuid, code text,
  name text, is_default boolean, unique(owner_id, code));
create table public.mp_orders(id text primary key, studio_id uuid not null references studios(id));
create table public.inventory_documents(id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references studios(id), location_id text references locations(id));
alter table public.inventory_documents enable row level security;
grant select, insert, update on public.inventory_documents to authenticated;
create policy inventory_test_scoped on public.inventory_documents for all to authenticated
  using (private.is_studio_member(studio_id)) with check (private.has_studio_role(studio_id,array['owner','manager','roaster']));
${readFileSync("supabase/migrations/20261116_r82_accept_studio_invite.sql", "utf8")}
`;

describe("Authentication V2 migration (local Postgres-compatible engine)", () => {
  const db = new PGlite();
  beforeAll(async () => {
    await db.exec(base);
    await db.exec(sql);
    await db.exec(billing);
    await db.exec("create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user()");
    for (const [name, id] of Object.entries(actors)) {
      await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())", [id, `${name}@example.test`]);
      await db.query("insert into auth.sessions(id,user_id) values ($1,$1)", [id]);
    }
  }, 20000);
  afterAll(async () => { await db.close(); });

  async function as(actor: keyof typeof actors, statement: string, params: string[] = []) {
    return db.transaction(async (tx) => {
      await tx.exec("set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.session',$1,true)", [actors[actor]]);
      return tx.query(statement, params);
    });
  }

  it("atomically provisions studios, keeps signup empty and blocks direct self-enrollment", async () => {
    expect((await as("owner", "select id from studios")).rows).toHaveLength(0);
    for (const id of [studio, studio, secondStudio]) {
      await as("owner", "select create_studio_v2('Test Studio',$1)", [id]);
    }
    expect((await db.query("select studio_id from locations")).rows).toHaveLength(2);
    expect((await as("outsider", "select id from studios")).rows).toHaveLength(0);
    await expect(as("outsider", "insert into studio_members(studio_id,user_id,role) values ($1,$2,'owner')", [studio, actors.outsider])).rejects.toThrow(/permission denied/);
    await expect(as("owner", "update studio_members set status='removed' where studio_id=$1", [studio])).rejects.toThrow(/LAST_OWNER/);
  });

  it("rejects cross-studio references when both studios are accessible", async () => {
    const { rows: [location] } = await db.query<{ id: string }>("select id from locations where studio_id=$1", [secondStudio]);
    await expect(as("owner", "insert into inventory_documents(studio_id,location_id) values ($1,$2)", [studio, location.id])).rejects.toThrow(/STUDIO_SCOPE_MISMATCH/);
    await as("owner", "insert into inventory_documents(studio_id,location_id) values ($1,$2)", [secondStudio, location.id]);
    await expect(as("owner", "update inventory_documents set studio_id=$1", [studio])).rejects.toThrow(/STUDIO_SCOPE_IMMUTABLE/);
    expect((await as("outsider", "select id from inventory_documents")).rows).toHaveLength(0);
  });

  it("binds invitations to verified email, hides digests and preserves roles on retry", async () => {
    await as("owner", `insert into studio_invites(studio_id,email,role,token_hash,expires_at,invited_by)
      values ($1,'member@example.test','roaster',$2,now() + interval '1 day',$3)`, [studio, hash, actors.owner]);
    await expect(as("member", "select token_hash from studio_invites")).rejects.toThrow(/permission denied/);
    await expect(as("outsider", "select accept_studio_invite($1)", [hash])).rejects.toThrow(/EMAIL_MISMATCH/);
    const first = await as("member", "select accept_studio_invite($1) as result", [hash]);
    const replay = await as("member", "select accept_studio_invite($1) as result", [hash]);
    expect(first.rows).toEqual(replay.rows);
    expect(first.rows).toEqual([{ result: { ok: true, studioId: studio, role: "roaster" } }]);
    expect((await as("member", "select id from studios")).rows).toEqual([{ id: studio }]);
    await expect(as("member", "select set_default_studio_v2($1)", [secondStudio])).rejects.toThrow(/FORBIDDEN/);
  });

  it("rejects expired, revoked and rotated tokens, and keeps decline idempotent", async () => {
    const old = "b".repeat(64);
    const rotated = "c".repeat(64);
    const expired = "d".repeat(64);
    const revoked = "e".repeat(64);
    const { rows: [invite] } = await db.query<{ id: string }>(
      "insert into studio_invites(studio_id,email,role,token_hash,expires_at,invited_by) values ($1,'member@example.test','viewer',$2,now() + interval '1 day',$3) returning id",
      [secondStudio, old, actors.owner],
    );
    await as("owner", "select rotate_studio_invite_v2($1,$2)", [invite.id, rotated]);
    await expect(as("member", "select accept_studio_invite($1)", [old])).rejects.toThrow(/NOT_FOUND/);
    await as("member", "select decline_studio_invite($1)", [rotated]);
    await as("member", "select decline_studio_invite($1)", [rotated]);
    await expect(as("member", "select accept_studio_invite($1)", [rotated])).rejects.toThrow(/REVOKED/);
    await db.query(
      "insert into studio_invites(studio_id,email,role,token_hash,expires_at,invited_by,revoked_at) values ($1,'member@example.test','viewer',$2,now() - interval '1 second',$4,null),($1,'member@example.test','viewer',$3,now() + interval '1 day',$4,now())",
      [secondStudio, expired, revoked, actors.owner],
    );
    await expect(as("member", "select accept_studio_invite($1)", [expired])).rejects.toThrow(/EXPIRED/);
    await expect(as("member", "select accept_studio_invite($1)", [revoked])).rejects.toThrow(/REVOKED/);
  });

  it("restricts owner transfer, applies archive revocation, and preserves ledger owner", async () => {
    const membership = await db.query<{ id: string }>("select id from studio_members where studio_id=$1 and user_id=$2", [studio, actors.member]);
    const id = membership.rows[0].id;
    await expect(as("member", "select manage_studio_v2($1,'archive')", [studio])).rejects.toThrow(/FORBIDDEN/);
    await as("owner", "select manage_studio_v2($1,'transfer',$2)", [studio, id]);
    expect((await db.query("select data_owner_id from studios where id=$1", [studio])).rows).toEqual([{ data_owner_id: actors.owner }]);
    await as("member", "select manage_studio_v2($1,'archive')", [studio]);
    expect((await as("owner", "select id from studios where id=$1", [studio])).rows).toHaveLength(0);
    await as("member", "select manage_studio_v2($1,'restore')", [studio]);
    expect((await as("owner", "select id from studios where id=$1", [studio])).rows).toHaveLength(1);
  });

  it("separates platform grants, audits reads and revokes live studio access", async () => {
    await expect(as("owner", "select platform_manage_v2('users')")).rejects.toThrow(/FORBIDDEN/);
    await expect(as("admin", "insert into private.platform_administrators(user_id) values ($1)", [actors.admin])).rejects.toThrow(/permission denied/);
    await db.query("insert into private.platform_administrators(user_id) values ($1)", [actors.admin]);
    await as("admin", "select platform_manage_v2('overview')");
    await expect(as("admin", "select platform_manage_v2('disable',$1)", [actors.member])).rejects.toThrow(/LAST_OWNER/);
    expect((await as("admin", "select id from studios")).rows).toHaveLength(0);
    await as("admin", "select platform_manage_v2('revoke_sessions',$1)", [actors.owner]);
    expect((await as("owner", "select id from studios")).rows).toHaveLength(0);
    expect((await db.query("select action from private.identity_audit where action like 'platform.%' order by id")).rows)
      .toEqual([{ action: "platform.overview" }, { action: "platform.revoke_sessions" }]);
  });

  it("scopes membership RPCs to verified studio members and grants one owner trial", async () => {
    await expect(as("outsider", "select studio_membership_v1($1)", [studio])).rejects.toThrow(/FORBIDDEN/);
    await expect(as("member", "select studio_membership_v1($1)", [secondStudio])).rejects.toThrow(/FORBIDDEN/);
    await expect(as("member", "select studio_trial_start_v1($1)", [secondStudio])).rejects.toThrow(/FORBIDDEN/);
    await expect(as("member", "select platform_membership_v1('config','{}'::jsonb)")).rejects.toThrow(/FORBIDDEN/);
    await expect(as("member", "select * from private.studio_access_grants")).rejects.toThrow(/permission denied/);
    await expect(db.transaction(async (tx) => {
      await tx.exec("set local role anon");
      return tx.query("select studio_membership_v1($1)", [studio]);
    })).rejects.toThrow(/permission denied/);
    const initial = await as("member", "select studio_membership_v1($1) as value", [studio]);
    expect(initial.rows[0]).toMatchObject({ value: {
      role: "owner", status: "free", trialDays: 14, trialAvailable: true, capabilities: { coreWrite: true, counter: false },
    } });
    const started = await as("member", "select studio_trial_start_v1($1) as value", [studio]);
    expect(started.rows[0]).toMatchObject({ value: {
      role: "owner", status: "trial", plan: "business", trialAvailable: false, capabilities: { counter: true, storefront: true },
    } });
    expect((await as("member", "select studio_trial_start_v1($1) as value", [studio])).rows).toEqual(started.rows);
    expect((await db.query("select id from private.identity_audit where action = 'membership.trial.start'")).rows).toHaveLength(1);
  });

  it("keeps history and exports after expiry and blocks direct RLS, RPC and storefront writes", async () => {
    const issued = await as("member", "insert into inventory_documents(studio_id) values($1) returning id", [studio]);
    expect(issued.rows).toHaveLength(1);
    await db.query("insert into mp_orders values ('trial-order',$1)", [studio]);
    await db.query(`update private.studio_trials set starts_at=now()-interval '15 days',
      ends_at=now()-interval '1 day' where studio_id=$1`, [studio]);
    const expired = await as("member", "select studio_membership_v1($1) as value", [studio]);
    expect(expired.rows[0]).toMatchObject({ value: { status: "expired", capabilities: {
      coreWrite: false, counter: false, storefront: false, historyRead: true, basicExport: true,
    } } });
    expect((await as("member", "select id from inventory_documents where studio_id=$1", [studio])).rows).toEqual(issued.rows);
    await expect(as("member", "select studio_trial_start_v1($1)", [studio])).rejects.toThrow(/TRIAL_UNAVAILABLE/);
    await expect(as("member", "insert into inventory_documents(studio_id) values($1)", [studio])).rejects.toThrow(/ENTITLEMENT_REQUIRED|row-level security/);
    await expect(db.query("insert into inventory_documents(studio_id) values($1)", [studio])).rejects.toThrow(/ENTITLEMENT_REQUIRED/);
    await expect(db.query("insert into mp_orders values ('expired-order',$1)", [studio])).rejects.toThrow(/ENTITLEMENT_REQUIRED/);
    const update = await as("member", "update inventory_documents set location_id=null where studio_id=$1 returning id", [studio]);
    expect(update.rows).toHaveLength(0);
  });

  it("changes trial and entitlement configuration only as platform admin, persists audit and never elevates employee roles", async () => {
    await as("admin", "select platform_membership_v1('setTrialDays',$1::jsonb)", [JSON.stringify({ trialDays: 21 })]);
    await as("admin", "select platform_membership_v1('grant',$1::jsonb)", [
      JSON.stringify({ studioId: studio, source: "internal", plan: "business" }),
    ]);
    await expect(as("admin", "select studio_membership_v1($1)", [studio])).rejects.toThrow(/FORBIDDEN/);

    // After the transfer above, "member" is the studio owner.
    const managerInvite = "f".repeat(64);
    await as("member", `insert into studio_invites(studio_id,email,role,token_hash,expires_at,invited_by)
      values ($1,'manager@example.test','manager',$2,now() + interval '1 day',$3)`, [studio, managerInvite, actors.member]);
    const accepted = await as("manager", "select accept_studio_invite($1) as result", [managerInvite]);
    expect(accepted.rows).toEqual([{ result: { ok: true, studioId: studio, role: "manager" } }]);
    const access = await as("manager", "select studio_membership_v1($1) as value", [studio]);
    expect(access.rows[0]).toMatchObject({ value: { role: "manager", status: "internal",
      capabilities: { coreWrite: true, counter: true, storefront: true, historyRead: true, basicExport: true } } });
    await as("manager", "insert into inventory_documents(studio_id) values($1)", [studio]);
    await expect(as("manager", "select platform_manage_v2('users')")).rejects.toThrow(/FORBIDDEN/);
    await expect(as("manager", "select platform_membership_v1('config','{}'::jsonb)")).rejects.toThrow(/FORBIDDEN/);
    await expect(as("manager", "select manage_studio_v2($1,'archive')", [studio])).rejects.toThrow(/FORBIDDEN/);
    await expect(as("manager", "select studio_membership_v1($1)", [secondStudio])).rejects.toThrow(/FORBIDDEN/);
    await db.query("insert into studio_members(studio_id,user_id,role) values($1,$2,'viewer')", [studio, actors.outsider]);
    const member = await as("outsider", "select studio_membership_v1($1) as value", [studio]);
    expect(member.rows[0]).toMatchObject({ value: { role: "viewer", status: "internal", trialDays: 21 } });
    await expect(as("outsider", "insert into inventory_documents(studio_id) values($1)", [studio])).rejects.toThrow(/row-level security/);
    await expect(as("outsider", "select platform_membership_v1('grant',$1::jsonb)", [
      JSON.stringify({ studioId: secondStudio, source: "internal", plan: "business" }),
    ])).rejects.toThrow(/FORBIDDEN/);
    await as("admin", "select platform_membership_v1('revoke',$1::jsonb)", [
      JSON.stringify({ studioId: studio, source: "internal" }),
    ]);
    expect((await as("member", "select studio_membership_v1($1) as value", [studio])).rows[0]).toMatchObject({ value: { status: "expired" } });
    const audit = await db.query("select action, membership_change->'after'->>'plan' as plan from private.identity_audit where membership_change is not null order by id");
    expect(audit.rows).toEqual([
      { action: "membership.setTrialDays", plan: null },
      { action: "membership.grant", plan: "business" },
      { action: "membership.revoke", plan: "business" },
    ]);
  });

});
