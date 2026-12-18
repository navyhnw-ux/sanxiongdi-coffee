import Taro from "@tarojs/taro";
import { storefrontStorageKey } from "./storefront";

const KEY = "mp-cart-v1";

export type CartLine = {
  skuId: string;
  productId: string;
  productName: string;
  skuName: string;
  /** 加入购物车时服务端返回的单价文案，只用于展示。 */
  unitPriceText: string;
  quantity: number;
  /** 不在客户端猜测库存；以服务端订单试算为准。 */
  availability?: "in_stock" | "out_of_stock";
};

export function loadCart(): CartLine[] {
  try {
    const raw = Taro.getStorageSync(storefrontStorageKey(KEY)) as string;
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CartLine[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCart(lines: CartLine[]): void {
  Taro.setStorageSync(storefrontStorageKey(KEY), JSON.stringify(lines));
}

export function addToCart(line: CartLine): void {
  const lines = loadCart();
  const existing = lines.find((item) => item.skuId === line.skuId);
  if (existing) {
    existing.quantity = Math.min(99, existing.quantity + line.quantity);
    existing.unitPriceText = line.unitPriceText;
  } else {
    lines.push({ ...line, quantity: Math.min(99, Math.max(1, line.quantity)) });
  }
  saveCart(lines);
}

export function setCartQty(skuId: string, quantity: number): void {
  const next = loadCart()
    .map((item) => (item.skuId === skuId ? { ...item, quantity } : item))
    .filter((item) => item.quantity > 0);
  saveCart(next);
}

export function clearCart(): void {
  saveCart([]);
}
