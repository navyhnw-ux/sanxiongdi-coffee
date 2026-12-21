// Run against the disposable RC GoTrue + PostgREST stack. This creates clearly named synthetic fixtures.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const origin = new URL(process.env.AUTH_V3_SUPABASE_ORIGIN ?? "http://127.0.0.1:54336");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname), "Use a loopback test stack.");
const jwtFile = (role) => {
  const key = role === "anon" ? "AUTH_V3_ANON_JWT_FILE" : "AUTH_V3_TEST_SERVICE_JWT_FILE";
  assert.ok(process.env[key], `Set ${key} to your isolated test JWT file.`);
  return readFileSync(process.env[key], "utf8").trim();
};
const anon = jwtFile("anon");
const service = jwtFile("service_role");
const container = process.env.AUTH_V3_TEST_PG_CONTAINER;
assert.ok(container?.startsWith("coffee-os-rc-"), "Set AUTH_V3_TEST_PG_CONTAINER to the disposable coffee-os-rc-* container.");
const run = randomUUID().slice(0, 8);
const password = randomBytes(32).toString("base64url");
const hash = () => createHash("sha256").update(randomBytes(32)).digest("hex");

async function request(path, jwt, payload, method = payload === undefined ? "GET" : "POST") {
  const response = await fetch(new URL(path, origin), { method, headers: {
    apikey: anon, authorization: `Bearer ${jwt}`, "content-type": "application/json",
  }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) });
  const data = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, data };
}

function successful(response, operation) {
  assert.equal(response.ok, true, operation + " HTTP " + response.status + " " + (response.data?.message ?? ""));
  return response.data;
}

async function actor(name) {
  const email = `auth-v3-${name}-${run}@example.test`;
  const user = successful(await request("/auth/v1/admin/users", service,
    { email, password, email_confirm: true }), "create local test identity");
  const session = successful(await request("/auth/v1/token?grant_type=password", anon, { email, password }), "authenticate local test identity");
  return { email, id: user.id, token: session.access_token };
}

const rpc = (who, name, parameters = {}) => request("/rest/v1/rpc/" + name, who.token, parameters);
const admin = await actor("admin");
const owner = await actor("owner");
const first = await actor("first");
const second = await actor("second");
const third = await actor("third");
assert.match(admin.id, /^[a-f0-9-]{36}$/);
execFileSync("docker", ["exec", container, "psql", "-Xq", "-v", "ON_ERROR_STOP=1", "-U", "postgres",
  "-c", `insert into private.platform_administrators(user_id) values ('${admin.id}')`]);

const applicationId = randomUUID();
const application = await rpc(owner, "studio_application_submit_v3", {
  p_name: `Isolated invite concurrency ${run}`, p_request_id: applicationId, p_details: "Only local fixtures",
});
assert.equal(successful(application, "submit").status, "pending");
const approvals = await Promise.all(Array.from({ length: 4 }, () =>
  rpc(admin, "platform_review_studio_v3", { p_application_id: applicationId, p_decision: "approve" }),
));
const ids = new Set(approvals.map((response) => successful(response, "concurrent approve").studioId));
assert.equal(ids.size, 1);
const [studio] = ids;
const adminRows = successful(await request("/rest/v1/studios?id=eq." + studio, admin.token), "platform admin has isolated data scope");
assert.deepEqual(adminRows, []);
console.log("PASS 4 concurrent approvals return one studio; platform administrator has no row access.");

const issue = (actorEmail, digest) => rpc(owner, "create_studio_invite_v3", {
  p_studio_id: studio, p_email: actorEmail, p_role: "roaster", p_hash: digest,
});
const firstHash = hash();
const firstInvite = successful(await issue(first.email, firstHash), "initial invitation");
assert.ok(Math.abs(new Date(firstInvite.expires_at).getTime() - Date.now() - 72 * 60 * 60 * 1000) < 30_000);
const rotation = (digest) => rpc(owner, "rotate_studio_invite_v3", {
  p_studio_id: studio, p_id: firstInvite.id, p_hash: digest,
});
successful(await rotation(hash()), "first rotation");
const latestHash = hash();
successful(await rotation(latestHash), "second rotation");
const overLimit = await rotation(hash());
assert.equal(overLimit.data.message, "INVITE_RATE_LIMIT");
const accept = (user, digest) => rpc(user, "accept_studio_invite", { p_token_hash: digest });
assert.equal((await accept(first, firstHash)).data.message, "NOT_FOUND");
assert.equal((await accept(second, latestHash)).data.message, "EMAIL_MISMATCH");
assert.equal((await accept(first, latestHash)).data.message, "MEMBER_LIMIT");
const readMembership = async () => successful(
  await rpc(owner, "studio_membership_v1", { p_studio_id: studio }), "read membership",
);
assert.equal((await readMembership()).status, "free");
assert.equal((await readMembership()).capabilities.counter, false);
const startTrial = () => rpc(owner, "studio_trial_start_v1", { p_studio_id: studio });
const trial = successful(await startTrial(), "start trial");
assert.equal(trial.status, "trial");
assert.equal(trial.capabilities.counter, true);
assert.equal(successful(await startTrial(), "retry trial").endsAt, trial.endsAt);
assert.match(studio, /^[a-f0-9-]{36}$/);
execFileSync("docker", ["exec", container, "psql", "-Xq", "-v", "ON_ERROR_STOP=1", "-U", "postgres",
  "-c", `update private.studio_trials set starts_at=now()-interval '16 days', ends_at=now()-interval '2 days' where studio_id='${studio}'`]);
const expired = await readMembership();
assert.equal(expired.status, "expired");
assert.equal(expired.plan, "free");
assert.equal(expired.capabilities.coreWrite, true);
assert.equal(expired.capabilities.historyRead, true);
assert.equal(expired.capabilities.basicExport, true);
assert.equal(expired.capabilities.counter, false);
assert.equal((await startTrial()).ok, false);
assert.equal(expired.capabilities.storefront, false);

assert.equal(expired.usage.memberLimit, 1);
assert.equal((await accept(first, latestHash)).data.message, "MEMBER_LIMIT");
const grant = async (plan) => successful(await rpc(admin, "platform_membership_v1", {
  p_action: "grant", p_payload: { studioId: studio, source: "subscription", plan,
    endsAt: new Date(Date.now() + 86400000).toISOString() },
}), "isolated plan grant");
await grant("lite");
assert.equal((await readMembership()).usage.memberLimit, 1);
assert.equal((await accept(first, latestHash)).data.message, "MEMBER_LIMIT");
await grant("professional");
assert.equal((await readMembership()).usage.memberLimit, 5);
console.log("PASS Free, expired and Lite block second seat; Pro permits five.");
const accepts = await Promise.all(Array.from({ length: 5 }, () => accept(first, latestHash)));
for (const response of accepts) assert.equal(successful(response, "concurrent accept").role, "roaster");
const rows = successful(await request("/rest/v1/studio_members?select=id,role&studio_id=eq." + studio + "&user_id=eq." + first.id,
  owner.token), "verify unique member");
assert.equal(rows.length, 1);
console.log("PASS 72h expiry, old digest invalidated, email match, persisted resend limit and 5 concurrent accepts with one member.");

for (const name of ["fourth", "fifth"]) {
  const person = await actor(name);
  const digest = hash();
  successful(await issue(person.email, digest), "fill Pro seats");
  successful(await accept(person, digest), "activate Pro seats");
}
const secondHash = hash();
const thirdHash = hash();
successful(await issue(second.email, secondHash), "second invitation");
successful(await issue(third.email, thirdHash), "third invitation");
const adds = await Promise.all([accept(second, secondHash), accept(third, thirdHash)]);
assert.equal(adds.filter(({ok}) => ok).length, 1);
assert.equal(adds.filter(({data}) => data?.message === "MEMBER_LIMIT").length, 1);
const activeMembers = successful(await request("/rest/v1/studio_members?select=id&status=eq.active&studio_id=eq." + studio,
  owner.token), "verify Pro member quota");
assert.equal(activeMembers.length, 5);
console.log("PASS simultaneous accepts competing for final Pro seat activate exactly one member.");

const member = `/rest/v1/studio_members?id=eq.${rows[0].id}&studio_id=eq.${studio}`;
successful(await request(member, owner.token, { status: "suspended" }, "PATCH"), "suspend member");
assert.deepEqual(successful(await request("/rest/v1/studios?id=eq." + studio, first.token), "old token cannot enter"), []);
assert.equal((await accept(first, latestHash)).data.message, "USED");
console.log("PASS paused member loses access immediately with original Auth token; accepted invitation cannot reactivate them.");

const applyInternal = (who) => rpc(who, "platform_membership_v1", {
  p_action: "grant", p_payload: { studioId: studio, source: "internal", plan: "business" },
});
assert.equal((await applyInternal(owner)).ok, false);
successful(await applyInternal(admin), "grant internal plan separately from workspace ownership");
const internal = await readMembership();
assert.equal(internal.status, "internal");
assert.equal(internal.capabilities.storefront, true);
assert.equal(internal.role, "owner");
console.log("PASS actual Free → one-time trial → expired Free fallback with paid capabilities denied → authorized internal Business.");
