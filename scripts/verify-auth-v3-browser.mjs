import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

function loopback(name, fallback) {
  const url = new URL(process.env[name] ?? fallback);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname), "Use a loopback fixture.");
  return url.origin;
}

const origin = loopback("AUTH_V3_TEST_ORIGIN", "http://127.0.0.1:3848");
const mailpit = loopback("AUTH_V3_TEST_MAILPIT", "http://127.0.0.1:55424");
const adminEmail = process.env.AUTH_V3_TEST_ADMIN_EMAIL;
const adminPassword = process.env.AUTH_V3_TEST_ADMIN_PASSWORD;
const output = process.env.AUTH_V3_TEST_SCREENSHOTS;
assert.ok(adminEmail?.endsWith("@example.test") && adminPassword, "Use an isolated platform administrator.");
if (output) mkdirSync(output, { recursive: true });
const testPassword = `Local fixture ${randomUUID()} A9!`;
const suffix = Date.now().toString(36);

async function confirmationLink(email, path = "/auth/verify") {
  for (let attempt = 0; attempt < 60; attempt++) {
    const results = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent("to:" + email)}`).then((r) => r.json());
    for (const message of results.messages ?? []) {
      const body = await fetch(`${mailpit}/api/v1/message/${message.ID}`).then((r) => r.json());
      const links = [...String(body.HTML ?? "").matchAll(/href="([^"]+)"/g)].map((match) => match[1].replaceAll("&amp;", "&"));
      const link = links.find((value) => value.includes(path + "?"));
      if (link) {
        const parsed = new URL(link);
        assert.equal(parsed.origin, origin);
        return parsed.href;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.fail("Verification email was not delivered to Mailpit.");
}

async function call(page, path, payload, method = payload ? "POST" : "GET") {
  return page.evaluate(async ({ path, payload, method }) => {
    const response = await fetch(path, {
      method,
      ...(payload && { headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }),
    });
    return { status: response.status, data: await response.json() };
  }, { path, payload, method });
}

async function ok(page, path, body, method) {
  const result = await call(page, path, body, method);
  assert.equal(result.data.ok, true, `${method ?? (body ? "POST" : "GET")} ${path}: ${result.status} ${result.data.error?.code ?? ""}`);
  return result.data.value;
}

async function signup(browser, email, invite) {
  const page = await browser.newPage();
  const search = new URLSearchParams({ mode: "register" });
  if (invite) search.set("invite", invite);
  await page.goto(`${origin}/login?${search}`);
  await page.getByLabel("邮箱", { exact: true }).fill(email);
  await page.getByLabel("密码", { exact: true }).fill(testPassword);
  await page.getByRole("button", { name: "发送验证邮件" }).click();
  await page.getByRole("status").filter({ hasText: "请查看邮箱" }).waitFor();
  assert.equal((await call(page, "/api/orders")).status, 401);
  const verified = await browser.newPage();
  await verified.goto(await confirmationLink(email));
  await verified.getByRole("button", { name: "确认邮箱" }).click();
  await verified.waitForURL((url) => url.pathname !== "/auth/verify");
  await page.close();
  return verified;
}

const browser = await chromium.launch({ executablePath: process.env.AUTH_V3_TEST_CHROME });
try {
  const admin = await browser.newPage();
  await admin.goto(origin + "/login");
  await admin.getByLabel("邮箱", { exact: true }).fill(adminEmail);
  await admin.getByLabel("密码", { exact: true }).fill(adminPassword);
  await admin.getByRole("button", { name: "登录", exact: true }).click();
  await admin.waitForURL((url) => url.pathname !== "/login");
  await ok(admin, "/api/platform/applications");
  const owner = await signup(browser, `v3-owner-${suffix}@example.test`);
  const other = await signup(browser, `v3-other-${suffix}@example.test`);
  assert.equal((await ok(owner, "/api/identity")).studioState, "no_membership");
  assert.equal((await call(owner, "/api/identity", { action: "create", id: randomUUID(), name: "旧直建入口" })).status, 409);
  assert.equal((await call(owner, "/api/platform/applications")).status, 403);

  const firstId = randomUUID();
  const request = { id: firstId, name: "V3 隔离工作室 A", details: "隔离浏览器验收，合成申请" };
  const { application: first } = await ok(owner, "/api/studio/applications", request);
  assert.equal(first.status, "pending");
  assert.equal((await call(owner, "/api/orders")).status, 403);
  const { application: rejected } = await ok(admin, "/api/platform/applications", { id: firstId, action: "reject", reason: "请补充经营说明" });
  assert.equal(rejected.status, "rejected");
  assert.ok((await ok(owner, "/api/studio/applications")).applications.some((item) => item.id === firstId && item.reason === "请补充经营说明"));

  const secondId = randomUUID();
  await ok(owner, "/api/studio/applications", { ...request, id: secondId, details: "已补充验收说明" });
  const reviewed = await Promise.all([
    call(admin, "/api/platform/applications", { id: secondId, action: "approve" }),
    call(admin, "/api/platform/applications", { id: secondId, action: "approve" }),
  ]);
  const accepted = reviewed.filter((result) => result.data.ok).map((result) => result.data.value.application);
  assert.ok(accepted.length >= 1 && reviewed.every((result) => [200, 409].includes(result.status)));
  const studioA = accepted[0].studioId;
  assert.ok(studioA && accepted.every((item) => item.studioId === studioA));

  const thirdId = randomUUID();
  await ok(other, "/api/studio/applications", { id: thirdId, name: "V3 隔离工作室 B", details: "隔离浏览器验收，合成申请" });
  const { application: third } = await ok(admin, "/api/platform/applications", { id: thirdId, action: "approve" });
  const studioB = third.studioId;
  assert.notEqual(studioA, studioB);
  await ok(owner, "/api/studio/active", { studioId: studioA });
  assert.equal((await call(owner, "/api/studio/active", { studioId: studioB })).status, 403);
  assert.equal((await call(admin, "/api/studio/active", { studioId: studioA })).status, 403);

  const free = await ok(owner, "/api/studio/membership");
  assert.equal(free.plan, "free");
  assert.equal(free.usage.members, 1);
  assert.equal(free.usage.memberLimit, 1);
  const trial = await ok(owner, "/api/studio/membership", { studioId: studioA });
  assert.equal(trial.status, "trial");
  assert.equal(trial.usage.memberLimit, 15);
  await owner.setViewportSize({ width: 1194, height: 834 });
  await owner.goto(origin + "/tablet/counter");
  await owner.getByText("暂无有效报价").waitFor();
  await owner.getByText("请选择顾客。平板不新建客户档案。").waitFor();
  assert.doesNotMatch(await owner.getByLabel("官方价目").innerText(), /[¥￥]/);
  assert.ok(await owner.getByRole("button", { name: "结算并出库" }).isDisabled());
  if (output) await owner.screenshot({ path: join(output, "ipad-unbound.png") });
  console.log("PASS: unbound iPad catalogue hides fallback prices and blocks checkout.");
  const staffEmail = `v3-staff-${suffix}@example.test`;
  const created = await ok(owner, "/api/studio/invites", { email: staffEmail, role: "viewer" });
  const invite = new URL(created.link);
  assert.equal(invite.pathname, "/invite/accept");
  const token = invite.searchParams.get("token");
  assert.ok(token);
  assert.equal((await call(other, "/api/studio/invites/accept", { token, action: "accept" })).status, 403);
  const staff = await signup(browser, staffEmail, token);
  const joined = await Promise.all([
    ok(staff, "/api/studio/invites/accept", { token, action: "accept" }),
    ok(staff, "/api/studio/invites/accept", { token, action: "accept" }),
  ]);
  assert.ok(joined.every((value) => value.studioId === studioA && value.role === "viewer"));
  assert.equal((await call(staff, "/api/studio/membership", { studioId: studioA })).status, 403);
  assert.equal((await call(staff, "/api/studio/invites", { email: staffEmail, role: "manager" })).status, 403);
  assert.equal((await call(staff, "/api/studio/active", { studioId: studioB })).status, 403);

  await owner.goto(origin + "/settings/account");
  await admin.goto(origin + "/platform/applications");
  if (output) {
    await owner.screenshot({ path: join(output, "owner-account.png"), fullPage: true });
    await admin.screenshot({ path: join(output, "platform-applications.png"), fullPage: true });
  }
  // Reset only the fresh synthetic staff account. A recovery link must require
  // explicit confirmation and must not establish a reusable signed-in session.
  const recovery = await browser.newPage();
  await recovery.goto(origin + "/login?mode=forgot");
  await recovery.getByLabel("邮箱", { exact: true }).fill(staffEmail);
  await recovery.getByRole("button", { name: "发送重置邮件" }).click();
  await recovery.getByText(/如果此邮箱可以重置密码/).waitFor();
  const link = await confirmationLink(staffEmail, "/auth/confirm");
  await recovery.goto(link);
  assert.equal((await call(recovery, "/api/orders")).status, 401);
  await recovery.getByRole("button", { name: "验证并设置新密码" }).click();
  const password = "Recovery " + randomUUID() + " A9!";
  await recovery.getByLabel("新密码", { exact: true }).fill(password);
  await recovery.getByLabel("确认新密码", { exact: true }).fill(password);
  await recovery.getByRole("button", { name: "保存新密码" }).click();
  await recovery.getByRole("button", { name: "使用新密码登录" }).waitFor();
  assert.equal((await call(recovery, "/api/orders")).status, 401);
  await recovery.goto(origin + "/login");
  await recovery.getByLabel("邮箱", { exact: true }).fill(staffEmail);
  await recovery.getByLabel("密码", { exact: true }).fill(password);
  await recovery.getByRole("button", { name: "登录", exact: true }).click();
  await recovery.waitForURL(url => url.pathname !== "/login");
  await ok(recovery, "/api/identity");
  console.log("PASS: Mailpit recovery, explicit confirmation, reset-session termination and new password login.");
  console.log("PASS: actual Auth and Mailpit signup, rejected/resubmitted applications, concurrent approvals, two studios, wrong invite email, concurrent invite replay, role and workspace denials.");
} finally {
  await browser.close();
}
