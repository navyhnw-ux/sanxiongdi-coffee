import { createHash } from "node:crypto";

export type IdempotentOrderBody = {
  items: Array<{ skuId: string; quantity: number }>;
  addressId: string;
  buyerNote: string;
  expectedTotalMinor: number;
};

/** 价格字段不进入哈希：客户端篡改单价不构成另一份请求，仍按服务端价校验。 */
export function hashOrderCreate(body: IdempotentOrderBody): string {
  const items = [...body.items]
    .map((item) => ({ skuId: item.skuId, quantity: item.quantity }))
    .sort((a, b) => a.skuId.localeCompare(b.skuId));
  return createHash("sha256")
    .update(
      JSON.stringify({
        op: "order.create",
        items,
        addressId: body.addressId,
        buyerNote: body.buyerNote,
        expectedTotalMinor: body.expectedTotalMinor,
      }),
    )
    .digest("hex");
}

export function hashAddressWrite(body: {
  op: "address.create" | "address.update";
  addressId?: string;
  name: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  detail: string;
  isDefault: boolean;
}): string {
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

export function hashCancel(orderId: string): string {
  return createHash("sha256")
    .update(JSON.stringify({ op: "order.cancel", orderId }))
    .digest("hex");
}
