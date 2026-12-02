import { Button, Text, Textarea, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { DemoBadge, Empty, ServerPrice } from "../../components/ui";
import { ApiError, api, newIdempotencyKey, type AddressItem, type PreviewValue } from "../../services/api";
import { clearCart, loadCart } from "../../services/cart";
import { loadSession } from "../../services/session";

export default function CheckoutPage() {
  const idempotencyKey = useRef(newIdempotencyKey("ord"));
  const [preview, setPreview] = useState<PreviewValue | null>(null);
  const [address, setAddress] = useState<AddressItem | null>(null);
  const [note, setNote] = useState("");
  const [expected, setExpected] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function load() {
    if (!loadSession()) {
      Taro.switchTab({ url: "/pages/mine/index" });
      return;
    }
    const lines = loadCart();
    if (lines.length === 0) {
      setError("购物袋是空的");
      return;
    }
    setError("");
    try {
      const addresses = await api<{ items: AddressItem[] }>("/api/mp/v1/addresses");
      const selected = addresses.items.find((item) => item.isDefault) ?? addresses.items[0] ?? null;
      setAddress(selected);
      const value = await api<PreviewValue>("/api/mp/v1/orders/preview", {
        method: "POST",
        data: {
          items: lines.map((item) => ({ skuId: item.skuId, quantity: item.quantity })),
          addressId: selected?.id,
        },
      });
      setPreview(value);
      setExpected(value.totalMinor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "试算失败");
    }
  }

  useDidShow(() => {
    void load();
  });

  async function submit() {
    if (!preview || expected === null || !address || submitting) return;
    const lines = loadCart();
    setSubmitting(true);
    setError("");
    try {
      const value = await api<{ order: { id: string } }>("/api/mp/v1/orders", {
        method: "POST",
        idempotencyKey: idempotencyKey.current,
        data: {
          items: lines.map((item) => ({ skuId: item.skuId, quantity: item.quantity })),
          addressId: address.id,
          buyerNote: note,
          expectedTotalMinor: expected,
        },
      });
      clearCart();
      Taro.redirectTo({ url: `/pages/order-detail/index?id=${value.order.id}` });
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "PRICE_CHANGED" && cause.details?.totalMinor) {
        setExpected(cause.details.totalMinor);
        setError(`${cause.message} ${cause.details.totalText ?? ""}`.trim());
      } else {
        setError(cause instanceof Error ? cause.message : "提交失败");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const blocked = submitting || !preview?.sellable || !address || expected === null;

  return (
    <View className="page">
      <DemoBadge label={preview?.demoLabel} />
      <Text className="page-title">确认订单</Text>
      <Text className="muted">提交后为待商家确认，尚未付款。</Text>
      {!address ? (
        <Empty title="还没有收货地址" />
      ) : (
        <View className="line" onClick={() => Taro.navigateTo({ url: "/pages/address/index" })}>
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
          {submitting ? "提交中" : "提交预订单"}
        </Button>
      </View>
    </View>
  );
}
