import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { shouldPushAfterRequest } from "@/lib/studio-access";

function readRepo(relativePath: string) {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("平板只读路径不会把快照写回云端", () => {
  it("读请求不 push；写请求才可能 push", () => {
    expect(shouldPushAfterRequest({ write: false, role: "owner" })).toBe(false);
    expect(shouldPushAfterRequest({ write: false, role: "roaster" })).toBe(false);
    expect(shouldPushAfterRequest({ write: true, role: "viewer" })).toBe(false);
    expect(shouldPushAfterRequest({ write: true, role: "roaster" })).toBe(true);
  });

  it("studioApiRead 固定 write:false，暂存库是每次新建的内存库", () => {
    const runtime = readRepo("src/db/runtime.ts");
    const client = readRepo("src/db/client.ts");
    const bridge = readRepo("src/db/cloud-bridge.ts");
    expect(runtime).toMatch(/studioApi\(handler, \{ write: false/);
    expect(client).toMatch(/openDatabase\(":memory:"/);
    const pull = bridge.split("export async function pullStudioData")[1]?.split(
      "function parentIdsForChild",
    )[0];
    const push = bridge.split("export async function pushStudioData")[1];
    expect(pull ?? "").not.toMatch(/upsertRows\(/);
    expect(push ?? "").toMatch(/upsertRows\(/);
  });

  it("跟随界面只 GET 只读接口，切换工作室是唯一 POST", () => {
    const sources = listFiles(resolve(process.cwd(), "src/components/tablet"))
      .concat(listFiles(resolve(process.cwd(), "src/app/tablet")))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(sources).not.toMatch(/AppShell/);
    expect(sources).not.toMatch(/manifest|serviceWorker|localStorage|indexedDB/i);
    expect(sources).not.toMatch(/新建批次|领料|记事件|开始烘焙|下发|中间件/);
    const posts = sources.match(/method:\s*"POST"/g) ?? [];
    expect(posts).toHaveLength(1);
    expect(sources).toMatch(/\/api\/studio\/active/);
    expect(sources).not.toMatch(/\/api\/roast-batches\/\$\{[^}]*\}\/(events|issue|start|finish)/);
  });

  it("平板页面先展示加载态，接口失败不得伪装成空数据", () => {
    const pages = readRepo("src/components/tablet/tablet-pages.tsx");
    const states = readRepo("src/components/tablet/tablet-states.tsx");
    expect(pages).toMatch(/loading && !fetchedAt \? <TabletSkeleton \/>/);
    expect(pages).toMatch(/curveError \? \(/);
    expect(pages).toMatch(/曲线响应无法解析/);
    expect(pages).toMatch(/批次响应无法解析/);
    expect(pages).toMatch(/!loading && detailError/);
    expect(pages).toMatch(/loading && !fetchedAt \? null : error \? null : green\.length === 0/);
    expect(pages).not.toMatch(/这条批次没有曲线。/);
    expect(states).toMatch(/timeZone: "Asia\/Shanghai"/);
  });

  it("成员列表接口不把第一条成员当成当前工作室", () => {
    const source = readRepo("src/app/api/studio/memberships/route.ts");
    expect(source).not.toMatch(/\.limit\(1\)/);
    expect(source).not.toMatch(/\.order\("created_at"/);
  });

  it("已登录再打开 /login 仍丢掉 next，本轮不改中间件", () => {
    const middleware = readRepo("src/middleware.ts");
    expect(middleware).toMatch(/user && pathname === "\/login"/);
    expect(middleware).toMatch(/url\.pathname = "\/"/);
    expect(middleware).toMatch(/url\.search = ""/);
  });
});
