import Taro from "@tarojs/taro";

const KEY = "mp-cart-v1";

export type CartLine = {
  skuId: string;
  productId: string;
  productName: string;
  skuName: string;
  /** 加入购物车时服务端返回的单价文案，只用于展示。 */
  unitPriceText: string;
  quantity: number;
  availability: "in_stock" | "out_of_stock";
};

export function loadCart(): CartLine[] {
  try {
    const raw = Taro.getStorageSync(KEY) as string;
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CartLine[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCart(lines: CartLine[]): void {
  Taro.setStorageSync(KEY, JSON.stringify(lines));
}

export function addToCart(line: CartLine): void {
  const lines = loadCart();
  const existing = lines.find((item) => item.skuId === line.skuId);
  if (existing) {
    existing.quantity = Math.min(99, existing.quantity + line.quantity);
    existing.unitPriceText = line.unitPriceText;
    existing.availability = line.availability;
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
