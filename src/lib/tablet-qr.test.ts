import { describe, expect, it } from "vitest";
import { publicQrPayload } from "./tablet-qr";

describe("平板公开二维码", () => {
  it("追溯、商品和订单只保留短参数", () => {
    expect(publicQrPayload("trace", "abCDEfghijklmnopqrstuv").ok).toBe(true);
    expect(publicQrPayload("trace", "short")).toEqual({ ok: false, reason: "暂无记录" });
    expect(publicQrPayload("product", "rock_blend_1")).toEqual({
      ok: true,
      payload: "pages/product/index?id=rock_blend_1",
    });
    expect(publicQrPayload("product", "unknown_bean")).toEqual({ ok: false, reason: "暂无记录" });
    expect(publicQrPayload("order", "SO12345678")).toEqual({
      ok: true,
      payload: "pages/order-detail/index?id=SO12345678",
    });
    expect(publicQrPayload("order", "含配比")).toEqual({ ok: false, reason: "暂无记录" });
  });
});