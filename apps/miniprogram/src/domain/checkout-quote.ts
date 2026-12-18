import { formatCnyMinor } from "./money";
import type { PreviewValue } from "../services/api";

type Selection = { skuId: string; quantity: number };

// Validation only. Never substitute a client-computed price in the submitted order.
export function checkQuote(quote: PreviewValue, items: readonly Selection[]): PreviewValue {
  if (!Array.isArray(quote?.lines) || !Array.isArray(quote.issues) || !items.length ||
      quote.lines.length !== items.length || items.length > 20) {
    throw Error("报价不完整，请返回购物袋重新核对。");
  }
  const quantities = new Map(items.map(({ skuId, quantity }) => [skuId, quantity]));
  let sum = 0;
  for (const line of quote.lines) {
    if (!line?.skuId || line.quantity !== quantities.get(line.skuId) || !quantities.delete(line.skuId) ||
        !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 99) {
      throw Error("商品或数量已变化，请返回购物袋重新核对。");
    }
    if (!Number.isSafeInteger(line.unitPriceMinor) || line.unitPriceMinor <= 0 ||
        line.unitPriceText !== formatCnyMinor(line.unitPriceMinor) ||
        !Number.isSafeInteger(line.lineTotalMinor) || line.lineTotalMinor !== line.quantity * line.unitPriceMinor ||
        line.lineTotalText !== formatCnyMinor(line.lineTotalMinor)) {
      throw Error("店铺售价待确认，暂时不能结算。");
    }
    sum += line.lineTotalMinor;
  }
  if (!Number.isSafeInteger(sum) || quote.subtotalMinor !== sum || quote.subtotalText !== formatCnyMinor(sum) ||
      !Number.isSafeInteger(quote.shippingFeeMinor) || quote.shippingFeeMinor < 0 ||
      quote.shippingFeeText !== formatCnyMinor(quote.shippingFeeMinor) ||
      !Number.isSafeInteger(quote.totalMinor) || quote.totalMinor !== sum + quote.shippingFeeMinor ||
      quote.totalText !== formatCnyMinor(quote.totalMinor)) {
    throw Error("报价金额不一致，请重新获取报价。");
  }
  return { ...quote, sellable: quote.sellable === true && quote.issues.length === 0 &&
    quote.lines.every(line => line.availability === "in_stock") };
}
