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
    const files = listFiles(resolve(process.cwd(), "src/components/tablet")).concat(
      listFiles(resolve(process.cwd(), "src/app/tablet")),
    );
    const ops = files.filter(
      (file) => file.endsWith("tablet-stock-desk.tsx") || file.endsWith(join("stock", "page.tsx")),
    );
    const sale = files.filter(
      (file) =>
        file.endsWith("tablet-counter-desk.tsx") ||
        file.endsWith("tablet-quality-desk.tsx") ||
        file.endsWith(join("orders", "page.tsx")) ||
        file.endsWith(join("quality", "page.tsx")),
    );
    const follow = files.filter((file) => !sale.includes(file) && !ops.includes(file));
    const sources = follow.map((file) => readFileSync(file, "utf8")).join("\n");
    expect(sources).not.toMatch(/AppShell/);
    expect(sources).not.toMatch(/localStorage|indexedDB/i);
    expect(sources).not.toMatch(/新建批次|记事件|开始烘焙|下发|中间件|过账|出库|入库/);
    expect(sources).toMatch(/scope:\s*TABLET_SW_SCOPE|scope:\s*"\/tablet\/"/);
    const policy = readRepo("src/lib/tablet-pwa-policy.ts");
    expect(policy).toContain('export const TABLET_SW_PATH = "/tablet/sw.js"');
    expect(policy).toContain('export const TABLET_SW_SCOPE = "/tablet/"');
    const posts = sources.match(/method:\s*"POST"/g) ?? [];
    expect(posts).toHaveLength(1);
    expect(sources).toMatch(/\/api\/studio\/active/);
    expect(sources).not.toMatch(/\/api\/roast-batches\/\$\{[^}]*\}\/(events|issue|start|finish)/);

    const saleSource = sale.map((file) => readFileSync(file, "utf8")).join("\n");
    expect(saleSource).toMatch(/\/api\/orders/);
    expect(saleSource).toMatch(/\/api\/tablet\/counter\/shipments/);
    expect(saleSource).not.toMatch(/["'`]\/api\/shipments/);
    const counterRoute = readRepo("src/app/api/tablet/counter/[...operation]/route.ts");
    expect(counterRoute).toContain('assertStudioCapability(supabase, active.studioId, "counter")');
    expect(counterRoute).toContain('if (resource === "shipments") return shipOrder(req);');
    expect(saleSource).toMatch(/\/api\/cupping-sessions/);
    expect(saleSource).not.toMatch(/\/api\/roast-batches/);
    const opsSource = ops.map((file) => readFileSync(file, "utf8")).join("\n");
    expect(opsSource).toMatch(/\/api\/roast-batches\/\$\{batchId\}\/issue/);
    expect(opsSource).toMatch(/\/api\/goods-receipts/);
    expect(opsSource).not.toMatch(/\/api\/orders/);
    expect(saleSource).not.toMatch(/localStorage|indexedDB/i);
  });

  it("成员列表接口不把第一条成员当成当前工作室", () => {
    const source = readRepo("src/app/api/studio/memberships/route.ts");
    expect(source).not.toMatch(/\.limit\(1\)/);
    expect(source).not.toMatch(/\.order\("created_at"/);
  });

  it("已登录时只有 /tablet 的 next 留在平板，其他 next 仍回首页", () => {
    const middleware = readRepo("src/middleware.ts");
    expect(middleware).toMatch(/user && pathname === "\/login"/);
    expect(middleware).toMatch(/loggedInLoginDestination/);
    expect(middleware).not.toMatch(/url\.pathname = "\/"/);
    expect(readRepo("src/lib/tablet-login-next.ts")).toMatch(/pathname: "\/"/);
  });
});
