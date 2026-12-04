import { Button, Text, Textarea, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { DemoBadge, Empty, ServerPrice } from "../../components/ui";
import { ApiError, api, newIdempotencyKey, type AddressItem, type PreviewValue } from "../../services/api";
import { clearCart, loadCart } from "../../services/cart";
import { loadSession } from "../../services/session";

type CheckoutAttempt = {
  key: string;
  data: {
    items: Array<{ skuId: string; quantity: number }>;
    addressId: string;
    buyerNote: string;
    expectedTotalMinor: number;
  };
};

const rejectedOrderCodes = new Set([
  "PRICE_CHANGED", "INSUFFICIENT_STOCK", "PRODUCT_UNAVAILABLE", "ADDRESS_REQUIRED",
]);

function cartItems() {
  return loadCart().map(({ skuId, quantity }) => ({ skuId, quantity }));
}

export default function CheckoutPage() {
  const inFlight = useRef(false);
  const quoteVersion = useRef(0);
  const [attempt, setAttempt] = useState<CheckoutAttempt | null>(null);
  const [quotedItems, setQuotedItems] = useState<CheckoutAttempt["data"]["items"]>([]);
  const [completedOrderId, setCompletedOrderId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewValue | null>(null);
  const [address, setAddress] = useState<AddressItem | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function load(notice = "") {
    const version = ++quoteVersion.current;
    setPreview(null);
    setAddress(null);
    if (!loadSession()) {
      Taro.switchTab({ url: "/pages/mine/index" });
      return;
    }
    const items = cartItems();
    if (items.length === 0) {
      setError("购物袋是空的");
      return;
    }
    setError(notice);
    try {
      const addresses = await api<{ items: AddressItem[] }>("/api/mp/v1/addresses");
      const selected = addresses.items.find((item) => item.isDefault) ?? addresses.items[0] ?? null;
      const value = await api<PreviewValue>("/api/mp/v1/orders/preview", {
        method: "POST",
        data: {
          items,
          addressId: selected?.id,
        },
      });
      if (version !== quoteVersion.current) return;
      setAddress(selected);
      setQuotedItems(items);
      setPreview(value);
    } catch (cause) {
      if (version === quoteVersion.current) setError(cause instanceof Error ? cause.message : "试算失败");
    }
  }

  useDidShow(() => {
    if (!inFlight.current && !attempt && !completedOrderId) void load();
  });

  function openOrder(id: string) {
    void Taro.redirectTo({ url: `/pages/order-detail/index?id=${encodeURIComponent(id)}` })
      .catch(() => setError("订单已提交。请重试打开订单，或到订单列表查看。"));
  }

  async function submit() {
    if (inFlight.current) return;
    if (completedOrderId) {
      openOrder(completedOrderId);
      return;
    }
    if (!preview?.sellable || !address) return;
    if (!attempt && JSON.stringify(cartItems()) !== JSON.stringify(quotedItems)) {
      await load("购物袋已更新，请核对最新报价后再提交。");
      return;
    }

    const current = attempt ?? {
      key: newIdempotencyKey("ord"),
      data: {
        items: quotedItems,
        addressId: address.id,
        buyerNote: note,
        expectedTotalMinor: preview.totalMinor,
      },
    };
    inFlight.current = true;
    setAttempt(current);
    setSubmitting(true);
    setError("");
    let orderId: string;
    try {
      const value = await api<{ order: { id: string } }>("/api/mp/v1/orders", {
        method: "POST",
        idempotencyKey: current.key,
        data: current.data,
      });
      if (!value?.order?.id) throw new Error("订单结果缺少编号");
      orderId = value.order.id;
    } catch (cause) {
      if (cause instanceof ApiError && rejectedOrderCodes.has(cause.code)) {
        setAttempt(null);
        await load(cause.code === "PRICE_CHANGED" ? "价格已更新，请核对最新应付金额后再提交。" : cause.message);
      } else {
        const detail = cause instanceof Error ? cause.message : "请求失败";
        setError(`暂未确认订单状态。请重试本次提交。 ${detail}`);
      }
      return;
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }

    setCompletedOrderId(orderId);
    if (JSON.stringify(cartItems()) === JSON.stringify(current.data.items)) {
      try {
        clearCart();
      } catch {
        // A cart storage failure must not turn a confirmed order into a retry.
      }
    }
    openOrder(orderId);
  }

  const blocked = submitting || (!completedOrderId && (!preview?.sellable || !address));

  return (
    <View className="page">
      <DemoBadge label="售价清单" />
      <Text className="page-title">确认订单</Text>
      <Text className="muted">提交后为待商家确认，尚未付款。</Text>
      {!address ? (
        <View>
          <Empty title="还没有收货地址" />
          <Button className="btn-secondary" onClick={() => void Taro.navigateTo({ url: "/pages/address/index" })}>管理收货地址</Button>
        </View>
      ) : (
        <View className="line" onClick={() => { if (!attempt) void Taro.navigateTo({ url: "/pages/address/index" }); }}>
          <View className="line-copy">
            <Text className="line-name">
              {address.name} {address.phone}
            </Text>
            <Text className="muted">
              {address.province}
              {address.city}
              {address.district}
              {address.detail}
            </Text>
          </View>
          <Text className="chev">›</Text>
        </View>
      )}
      {preview?.lines.map((line) => (
        <View className="line" key={line.skuId}>
          <View className="line-copy">
            <Text className="line-name">{line.productName}</Text>
            <Text className="muted">
              {line.name} × {line.quantity}
            </Text>
          </View>
          <ServerPrice text={line.lineTotalText} />
        </View>
      ))}
      {preview ? (
        <View className="receipt">
          <View className="receipt-row">
            <Text className="muted">商品</Text>
            <Text className="price">{preview.subtotalText}</Text>
          </View>
          <View className="receipt-row">
            <Text className="muted">运费</Text>
            <Text className="price">{preview.shippingFeeText}</Text>
          </View>
          {preview.shippingNote ? <Text className="muted">{preview.shippingNote}</Text> : null}
          <View className="receipt-row">
            <Text>应付</Text>
            <ServerPrice text={preview.totalText} />
          </View>
        </View>
      ) : null}
      <Textarea
        className="textarea"
        value={note}
        maxlength={120}
        disabled={Boolean(attempt)}
        placeholder="备注，选填"
        onInput={(event) => setNote(event.detail.value)}
      />
      {error ? <Text className="error">{error}</Text> : null}
      <View className="dock">
        <View>
          <Text className="muted">应付</Text>
          <ServerPrice text={preview?.totalText} />
        </View>
        <Button
          className="btn"
          {...(blocked ? { disabled: true } : {})}
          {...(submitting ? { loading: true } : {})}
          onClick={() => void submit()}
        >
          {submitting ? "提交中" : completedOrderId ? "查看订单" : attempt ? "重试本次提交" : "提交预订单"}
        </Button>
      </View>
    </View>
  );
}
