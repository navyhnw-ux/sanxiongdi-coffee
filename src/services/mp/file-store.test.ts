import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MpGateway } from "./gateway";
import { attachFilePersistence, previewFilePath } from "./file-store";
import { MpPreviewStore } from "./store";

describe("mp preview file", () => {
  it("reloads an order and the bean list without a hosted database", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mp-preview-"));
    const file = path.join(dir, "mp-sales-preview.json");
    const first = new MpPreviewStore({ rateLimit: false, now: () => Date.parse("2026-12-02T00:00:00Z") });
    attachFilePersistence(first, file);
    const app = new MpGateway(first);
    const login = app.previewLogin({ previewSubject: "file-user" }, { NODE_ENV: "test" }, "local");
    expect(login.ok).toBe(true);
    if (!login.ok) return;
    const address = app.createAddress(
      `Bearer ${login.value.session}`,
      {
        name: "陈一",
        phone: "13800138000",
        province: "上海市",
        city: "上海市",
        district: "徐汇区",
        detail: "演示路 1 号",
        isDefault: true,
      },
      "file-addr-01",
    );
    expect(address.ok).toBe(true);
    if (!address.ok) return;
    const order = app.createOrder(
      `Bearer ${login.value.session}`,
      {
        items: [{ skuId: "blind_box_18x4", quantity: 1, unitPriceMinor: 1 }],
        addressId: address.value.address.id,
        expectedTotalMinor: 1990,
      },
      "file-order-01",
    );
    expect(order.ok).toBe(true);
    app.merchantSetOffered("spark_blend", false);

    const second = new MpPreviewStore({ rateLimit: false });
    attachFilePersistence(second, file);
    const again = new MpGateway(second);
    expect(again.store.orders.size).toBe(1);
    expect(again.product("spark_blend").ok).toBe(false);
    expect(again.product("blind_box").ok).toBe(true);
    expect(previewFilePath(dir).endsWith("mp-sales-preview.json")).toBe(true);
  });
});
