import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { decideMerchantPreorderWrite } from "./mp-merchant-gate";

describe("预烘焙商家写入判定", () => {
  it("未配置云端时放行，供本地文件预览", () => {
    expect(
      decideMerchantPreorderWrite({
        configured: false,
        signedIn: false,
        membershipOk: false,
      }).ok,
    ).toBe(true);
  });

  it("已配置云端时，未登录和只读角色都不能写", () => {
    expect(
      decideMerchantPreorderWrite({
        configured: true,
        signedIn: false,
        membershipOk: false,
      }),
    ).toMatchObject({ ok: false, httpStatus: 401, code: "UNAUTHENTICATED" });

    expect(
      decideMerchantPreorderWrite({
        configured: true,
        signedIn: true,
        membershipOk: false,
        membershipMessage: "请先选择当前工作室",
      }),
    ).toMatchObject({
      ok: false,
      httpStatus: 403,
      message: "请先选择当前工作室",
    });

    expect(
      decideMerchantPreorderWrite({
        configured: true,
        signedIn: true,
        membershipOk: true,
        role: "viewer",
      }),
    ).toMatchObject({ ok: false, httpStatus: 403 });

    expect(
      decideMerchantPreorderWrite({
        configured: true,
        signedIn: true,
        membershipOk: true,
        role: "roaster",
      }).ok,
    ).toBe(true);
  });

  it("豆单和进度的写入不走会整库写回的 studioApi", () => {
    const catalog = readFileSync(
      resolve(process.cwd(), "src/app/api/studio/mp-catalog/route.ts"),
      "utf8",
    );
    const progress = readFileSync(
      resolve(process.cwd(), "src/app/api/studio/mp-orders/[id]/progress/route.ts"),
      "utf8",
    );
    const catalogPost = catalog.split("export async function POST")[1] ?? "";
    const progressPost = progress.split("export async function POST")[1] ?? "";
    for (const source of [catalogPost, progressPost]) {
      expect(source).toMatch(/assertMerchantPreorderWrite/);
      expect(source).not.toMatch(/studioApi|pushStudioData|pullStudioData/);
    }
    expect(catalog).not.toMatch(/pushStudioData/);
    expect(progress).not.toMatch(/pushStudioData/);
  });
});
