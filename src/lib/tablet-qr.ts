import { create } from "qrcode";
import { resolveOfficialProductId } from "@/lib/tablet-catalog-adapter";

const SECRET = /配比|生豆|曲线|RoR|排产/;

export type PublicQr =
  | { ok: true; payload: string }
  | { ok: false; reason: "暂无记录" };

/** 与小程序页面参数一致：追溯是短码，商品和订单只带公开 id。 */
export function publicQrPayload(kind: "trace" | "product" | "order", value: string): PublicQr {
  const token = value.trim();
  if (!token || SECRET.test(token)) return { ok: false, reason: "暂无记录" };
  if (kind === "trace") {
    if (!/^[A-Za-z0-9_-]{22,32}$/.test(token)) return { ok: false, reason: "暂无记录" };
    return { ok: true, payload: token };
  }
  if (kind === "product") {
    const productId = resolveOfficialProductId(token);
    if (!productId) return { ok: false, reason: "暂无记录" };
    return { ok: true, payload: `pages/product/index?id=${productId}` };
  }
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(token)) return { ok: false, reason: "暂无记录" };
  return { ok: true, payload: `pages/order-detail/index?id=${token}` };
}

export function publicQrSvg(payload: string): string {
  if (SECRET.test(payload) || payload.length > 80) throw new Error("二维码内容无效");
  const { modules } = create(payload, { errorCorrectionLevel: "M" });
  const size = modules.size;
  const cells: string[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      if (modules.get(row, column)) cells.push(`M${column} ${row}h1v1h-1z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img"><title>${payload}</title><path d="${cells.join("")}"/></svg>`;
}
