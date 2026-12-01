import { Button, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useEffect, useRef, useState } from "react";
import { DemoBanner, ServerPrice } from "../../components/ui";
import { api, newIdempotencyKey, type PublicOrder } from "../../services/api";

export default function OrderDetailPage() {
  const router = useRouter();
  const orderId = router.params.id ?? "";
  const cancelKey = useRef(newIdempotencyKey("cancel"));
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);

  async function load() {
    if (!orderId) return;
    setError("");
    try {
      const value = await api<{ order: PublicOrder }>(`/api/mp/v1/orders/${orderId}`);
      setOrder(value.order);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "订单加载失败");
    }
  }

  useEffect(() => {
    void load();
  }, [orderId]);

  async function cancel() {
    if (!order || cancelling) return;
    setCancelling(true);
    try {
      const value = await api<{ order: PublicOrder }>(`/api/mp/v1/orders/${order.id}/cancel`, {
        method: "POST",
        idempotencyKey: cancelKey.current,
      });
      setOrder(value.order);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "取消失败");
    } finally {
      setCancelling(false);
    }
  }

  return (
    <View className="page">
      <DemoBanner />
      {error ? <Text className="error">{error}</Text> : null}
      {order ? (
        <>
          <Text className="h1">{order.externalStatus}</Text>
          <Text className="muted">{order.code}</Text>
          <Text className="muted">{order.paymentStatusLabel}</Text>
          {order.items.map((item) => (
            <View className="card" key={item.skuId}>
              <Text className="card-title">{item.productName}</Text>
              <Text className="muted">
                {item.name} × {item.quantity}
              </Text>
              <ServerPrice text={item.lineTotalText} />
            </View>
          ))}
          <View className="card">
            <View className="row">
              <Text>应付</Text>
              <ServerPrice text={order.totalText} />
            </View>
            <Text>
              {order.address.name} {order.address.phone}
            </Text>
            <Text>
              {order.address.province}
              {order.address.city}
              {order.address.district}
              {order.address.detail}
            </Text>
            {order.buyerNote ? <Text className="muted">备注 {order.buyerNote}</Text> : null}
          </View>
          <Text className="h2">进度</Text>
          {order.timeline.map((item) => (
            <View className="timeline-item" key={`${item.at}-${item.label}`}>
              <Text>{item.label}</Text>
              <Text className="muted">{item.at.replace("T", " ").slice(0, 16)}</Text>
            </View>
          ))}
          <Button
            className="btn-secondary"
            onClick={() => Taro.navigateTo({ url: `/pages/shipments/index?id=${order.id}` })}
          >
            查看物流
          </Button>
          {order.externalStatus === "待商家确认" ? (
            <Button className="btn-quiet" {...(cancelling ? { disabled: true } : {})} onClick={() => void cancel()}>
              {cancelling ? "取消中" : "取消订单"}
            </Button>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
