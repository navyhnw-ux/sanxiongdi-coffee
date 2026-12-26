import { chromium, devices } from "playwright-core";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

function localOrigin(value) {
  const url = new URL(value);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname), "Use an isolated loopback service.");
  return url.origin;
}
const origin = localOrigin(process.env.AUTH_V2_TEST_ORIGIN ?? "http://127.0.0.1:3868");
const mailpit = localOrigin(process.env.AUTH_V2_TEST_MAILPIT_URL ?? "http://127.0.0.1:55424");
const chrome = process.env.AUTH_V2_TEST_CHROME;
const screenshots = process.env.AUTH_V2_TEST_SCREENSHOTS;
if (screenshots) mkdirSync(screenshots, { recursive: true });
const screenshot = (page, name) => screenshots && page.screenshot({ path: join(screenshots, name) });
const suffix = Date.now().toString(36);
const password = "Coffee Auth Test (local) 2026!";
const nextPassword = "Coffee Auth Test (local) Updated 2026!";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const owner = `owner-${suffix}@example.test`;
const teammate = `staff-${suffix}@example.test`;
const workspace = `本地验收工作室 ${suffix}`;

async function mailLink(address, expected) {
  for (let i = 0; i < 40; i++) {
    const result = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent("to:" + address)}`).then((r) => r.json());
    for (const message of result.messages ?? []) {
      const body = await fetch(`${mailpit}/api/v1/message/${message.ID}`).then((r) => r.json());
      const hrefs = [...String(body.HTML ?? "").matchAll(/href="([^"]+)"/g)].map((match) => match[1].replaceAll("&amp;", "&"));
      const link = hrefs.find((href) => href.includes(expected));
      if (link) return new URL(link);
    }
    await delay(400);
  }
  throw new Error("Expected local Auth email did not appear");
}

async function signup(browser, address, invite) {
  const signupContext = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await signupContext.newPage();
  await page.goto(origin + "/login?mode=register" + (invite ? "&invite=" + encodeURIComponent(invite) : ""));
  await page.getByRole("heading", { name: "注册账号" }).waitFor();
  await page.getByLabel("邮箱", { exact: true }).fill(address);
  await page.getByLabel("密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "发送验证邮件" }).click();
  await page.getByRole("status").filter({ hasText: "请查看邮箱" }).waitFor();
  if (!invite) {
    await page.getByLabel("邮箱", { exact: true }).fill("");
    await page.getByLabel("密码", { exact: true }).fill("");
    await screenshot(page, "auth-v2-mobile-registration.png");
  }
  await signupContext.close();
  const context = await browser.newContext({ ...devices["iPad (gen 7)"], defaultBrowserType: "chromium" });
  const verified = await context.newPage();
  const link = await mailLink(address, "/auth/verify?");
  assert.equal(link.origin, origin);
  await verified.goto(link.href);
  await verified.getByRole("button", { name: "确认邮箱" }).click();
  return { context, page: verified, link };
}

async function api(page, route, payload) {
  return page.evaluate(async ({ route, payload }) => {
    const res = await fetch(route, payload ? {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    } : { cache: "no-store" });
    return { status: res.status, body: await res.json() };
  }, { route, payload });
}

(async () => {
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const actor = await signup(browser, owner);
    await actor.page.getByRole("button", { name: "创建工作室" }).waitFor();
    assert.equal((await api(actor.page, "/api/identity")).body.value.studioState, "no_membership");
    await screenshot(actor.page, "auth-v2-tablet-account.png");

    const replay = await browser.newPage();
    await replay.goto(actor.link.href);
    await replay.getByRole("button", { name: "确认邮箱" }).click();
    await replay.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("mode") === "password");
    await replay.getByRole("status").filter({ hasText: "密码登录" }).waitFor();
    await replay.getByLabel("密码", { exact: true }).waitFor();
    await replay.close();
    await actor.page.getByLabel("新工作室名称").fill(workspace);
    await actor.page.getByRole("button", { name: "创建工作室" }).click();
    await actor.page.waitForURL(origin + "/");
    const active = (await api(actor.page, "/api/identity")).body.value;
    assert.equal(active.studioState, "active_studio");
    assert.ok(active.activeStudioId);
    const invite = await api(actor.page, "/api/studio/invites", { email: teammate, role: "roaster" });
    assert.equal(invite.status, 200);
    assert.equal(invite.body.value.delivery, "unconfigured", "Local browser test must not send external invitations.");
    const token = new URL(invite.body.value.link).searchParams.get("invite");
    assert.ok(token);
    const staff = await signup(browser, teammate, token);
    await staff.page.getByRole("heading", { name: "接受邀请" }).waitFor();
    const responses = await Promise.all([
      api(staff.page, "/api/studio/invites/accept", { token, action: "accept" }),
      api(staff.page, "/api/studio/invites/accept", { token, action: "accept" }),
    ]);
    assert.equal(responses.every(({ body }) => body.ok && body.value.role === "roaster"), true);
    assert.equal((await api(staff.page, "/api/identity")).body.value.activeStudioId, active.activeStudioId);
    assert.equal((await api(staff.page, "/api/identity", { action: "platform.overview" })).status, 403);

    const second = randomUUID();
    assert.equal((await api(actor.page, "/api/identity", { action: "create", id: second, name: "第二个本地工作室" })).status, 200);
    assert.equal((await api(staff.page, "/api/studio/active", { studioId: second })).status, 403);
    await actor.context.clearCookies({ name: "active_studio_id" });
    await actor.page.goto(origin);
    await actor.page.getByRole("heading", { name: "选择工作室" }).waitFor();
    await actor.page.getByRole("button", { name: workspace, exact: true }).waitFor();
    await screenshot(actor.page, "auth-v2-tablet-workspace-picker.png");
    await Promise.all([
      actor.page.waitForEvent("framenavigated", { predicate: (frame) => frame === actor.page.mainFrame() }),
      actor.page.getByRole("button", { name: workspace, exact: true }).click(),
    ]);
    assert.equal((await api(actor.page, "/api/identity")).body.value.activeStudioId, active.activeStudioId);
    await actor.page.goto(origin + "/tablet/home");
    await actor.page.waitForURL("**/tablet/home");
    console.log("PASS real local Auth: cross-browser signup, replay, onboarding, create, concurrent invite, selection, cross-tenant denial, tablet route");

    const recovery = await browser.newPage({ ...devices["Pixel 7"] });
    await recovery.goto(origin + "/login");
    await recovery.getByRole("button", { name: "忘记密码？" }).click();
    await recovery.getByLabel("邮箱", { exact: true }).fill(owner);
    await recovery.getByRole("button", { name: "发送重置邮件" }).click();
    await recovery.getByRole("status").filter({ hasText: "如果此邮箱可以重置密码" }).waitFor();
    const recoveryLink = await mailLink(owner, "type=recovery");
    const hash = recoveryLink.searchParams.get("token_hash") || recoveryLink.searchParams.get("token");
    assert.ok(hash);
    await recovery.goto(origin + "/auth/confirm?type=recovery&token_hash=" + encodeURIComponent(hash));
    await recovery.getByRole("button", { name: "验证并设置新密码" }).click();
    await recovery.getByRole("heading", { name: "设置新密码" }).waitFor();
    await recovery.getByLabel("新密码", { exact: true }).fill(nextPassword);
    await recovery.getByLabel("确认新密码", { exact: true }).fill(nextPassword);
    await recovery.getByRole("button", { name: /^更新密码$|^保存新密码$|^更新密码并登录$/ }).click();
    await recovery.getByRole("button", { name: "使用新密码登录" }).waitFor();
    await recovery.goto(origin + "/login");
    await recovery.getByLabel("邮箱", { exact: true }).fill(owner);
    await recovery.getByLabel("密码", { exact: true }).fill(password);
    await recovery.getByRole("button", { name: "登录", exact: true }).click();
    await recovery.getByRole("alert").filter({ hasText: "邮箱或密码不正确" }).waitFor();
    await recovery.getByLabel("密码", { exact: true }).fill(nextPassword);
    await recovery.getByRole("button", { name: "登录", exact: true }).click();
    await recovery.waitForURL(origin + "/");
    console.log("PASS real local Auth: recovery link, successful reset and sign-in with new password");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
