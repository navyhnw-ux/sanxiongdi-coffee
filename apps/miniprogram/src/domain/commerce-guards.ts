import type { Offer } from "./brand-shelf";
import { hasConfirmedPrice } from "./money";

export type PurchaseIntent = "add" | "checkout";

export type PurchaseDecision =
  | { ok: true }
  | { ok: false; code: "candidate" | "unmapped" | "hidden" | "price" | "stock" | "login" | "empty"; reason: string };

export function decidePurchase(input: {
  offer: Offer | "none";
  availability?: "in_stock" | "out_of_stock";
  hidePrice?: boolean;
  priceText?: string;
  loggedIn: boolean;
  intent: PurchaseIntent;
  quantity: number;
}): PurchaseDecision {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 99) {
    return { ok: false, code: "empty", reason: "数量需要在 1 到 99 之间。" };
  }
  if (input.offer === "candidate") return { ok: false, code: "candidate", reason: "选品中，未定价，不能下单。" };
  if (input.offer === "menu_unmapped") {
    return { ok: false, code: "unmapped", reason: "官方菜单已确认，当前店铺未开售，不能下单。" };
  }
  if (input.offer === "none") return { ok: false, code: "empty", reason: "还没有可购买的规格。" };
  if (input.hidePrice) return { ok: false, code: "hidden", reason: "这是专属价格，当前账号不能购买。" };
  if (input.availability === "out_of_stock") return { ok: false, code: "stock", reason: "暂时没有可售库存。" };
  if (!hasConfirmedPrice(input.priceText)) return { ok: false, code: "price", reason: "店铺售价待确认，不能下单。" };
  if (input.availability !== "in_stock") return { ok: false, code: "stock", reason: "正在核对可售库存，暂时不能下单。" };
  if (input.intent === "checkout" && !input.loggedIn) return { ok: false, code: "login", reason: "登录后才能结算。" };
  return { ok: true };
}

export function b2bNotice(status: string | undefined): string | null {
  if (!status || status === "none") return null;
  if (status === "pending") return "批发资格审核中。零售菜单价不会当作你的专属价，结算只认服务端报价。";
  if (status === "active") return "这是批发账号。专属价格只以服务端报价为准，页面不展示零售菜单价。";
  return "账号带有批发标识。专属价格未确认前，不以页面上的零售价下单。";
}
