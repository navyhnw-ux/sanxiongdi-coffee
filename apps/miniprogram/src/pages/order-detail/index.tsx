import { Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useEffect, useRef, useState } from "react";
import { DemoBadge, ServerPrice } from "../../components/ui";
import { fulfillmentNote } from "../../domain/failure";
import { describePayment } from "../../domain/payment-copy";
import { api, newIdempotencyKey, type PublicOrder } from "../../services/api";

export default function OrderDetailPage() {
  const router = useRouter();
  const orderId = router.params.id ?? "";
  const cancelKey = useRef(newIdempotencyKey("cancel"));
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    void api<{ order: PublicOrder }>(`/api/mp/v1/orders/${orderId}`)
      .then((value) => setOrder(value.order))
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "订单加载失败");
      });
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
      <DemoBadge label="技术预览 · 订单状态非正式支付" />
      {error ? <Text className="error">{error}</Text> : null}
      {order ? (
        <>
          <Text className="kicker">{order.code}</Text>
          <Text className="h1">{order.externalStatus}</Text>
          <Text className={describePayment(order.paymentStatus, order.paymentStatusLabel).tone === "danger" ? "error" : "warning"}>
            {describePayment(order.paymentStatus, order.paymentStatusLabel).title}
          </Text>
          <Text className="muted">{describePayment(order.paymentStatus, order.paymentStatusLabel).detail}</Text>
          {order.stages?.map((stage) => (
            <Text className={stage.reached ? "index-item" : "muted"} key={stage.label}>
              {stage.reached ? "● " : "○ "}
              {stage.label}
            </Text>
          ))}
          {order.guidance ? <Text className="prose">{order.guidance}</Text> : null}
          {order.items.map((item) => (
            <View className="line" key={item.skuId}>
              <View className="line-copy">
                <Text className="line-name">{item.productName}</Text>
                <Text className="muted">
                  {item.name} × {item.quantity}
                </Text>
              </View>
              <ServerPrice text={item.lineTotalText} />
            </View>
          ))}
          <View className="receipt">
            <View className="receipt-row">
              <Text>应付</Text>
              <ServerPrice text={order.totalText} />
            </View>
            <Text className="line-name">
              {order.address.name} {order.address.phone}
            </Text>
            <Text className="muted">
              {order.address.province}
              {order.address.city}
              {order.address.district}
              {order.address.detail}
            </Text>
            {order.buyerNote ? <Text className="muted">备注 {order.buyerNote}</Text> : null}
          </View>
          {order.timeline.map((item) => (
            <View className="timeline-item" key={`${item.at}-${item.label}`}>
              <Text>{item.label}</Text>
              <Text className="muted">{item.at.replace("T", " ").slice(0, 16)}</Text>
            </View>
          ))}
          <Text className="prose">{fulfillmentNote(order.externalStatus)}</Text>
          <View className="menu-row" onClick={() => Taro.navigateTo({ url: `/pages/shipments/index?id=${order.id}` })}>
            <Text>物流或发货记录</Text>
            <Text className="chev">›</Text>
          </View>
          <View className="menu-row" onClick={() => Taro.navigateTo({ url: "/pages/service/index" })}>
            <Text>售后说明</Text>
            <Text className="chev">›</Text>
          </View>
          {order.externalStatus === "待商家确认" ? (
            <Text className="text-link" onClick={() => void cancel()}>
              {cancelling ? "取消中" : "取消订单"}
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
