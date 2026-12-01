import { Button, Text, Textarea, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { DemoBanner, Empty, Notice, ServerPrice } from "../../components/ui";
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
      setError("购物车里没有可结算的商品");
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
        setError(`${cause.message} 最新金额 ${cause.details.totalText ?? ""}`.trim());
      } else {
        setError(cause instanceof Error ? cause.message : "提交失败");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View className="page">
      <DemoBanner label={preview?.demoLabel} />
      <Text className="h1">确认订单</Text>
      <Notice>提交后进入「待商家确认」。这里不会发起微信支付，也不会显示已支付。</Notice>
      {!address ? (
        <Empty title="还没有收货地址" body="请先新增地址。改地址不会影响已经提交的订单。" />
      ) : (
        <View className="card">
          <Text className="card-title">{address.name}</Text>
          <Text className="muted">{address.phone}</Text>
          <Text>
            {address.province}
            {address.city}
            {address.district}
            {address.detail}
          </Text>
        </View>
      )}
      <Button className="btn-quiet" onClick={() => Taro.navigateTo({ url: "/pages/address/index" })}>
        管理地址
      </Button>
      {preview?.lines.map((line) => (
        <View className="card" key={line.skuId}>
          <Text className="card-title">{line.productName}</Text>
          <Text className="muted">
            {line.name} × {line.quantity}
          </Text>
          <Text className="muted">单价 {line.unitPriceText}</Text>
          <ServerPrice text={line.lineTotalText} />
        </View>
      ))}
      {preview ? (
        <View className="card">
          <View className="row">
            <Text>商品</Text>
            <Text className="price">{preview.subtotalText}</Text>
          </View>
          <View className="row">
            <Text>运费</Text>
            <Text className="price">{preview.shippingFeeText}</Text>
          </View>
          {preview.shippingNote ? <Text className="muted">{preview.shippingNote}</Text> : null}
          <View className="row">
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
      <Button
        className="btn"
        {...(submitting || !preview?.sellable || !address || expected === null ? { disabled: true } : {})}
        {...(submitting ? { loading: true } : {})}
        onClick={() => void submit()}
      >
        {submitting ? "提交中" : "提交预订单"}
      </Button>
    </View>
  );
}
