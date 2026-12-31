import { Button, Text, View } from "@tarojs/components";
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

  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!orderId) { setError("缺少订单编号"); return; }
    let active = true;
    setError("");
    setOrder(null);
    void api<{ order: PublicOrder }>(`/api/mp/v1/orders/${orderId}`)
      .then((value) => { if (active) setOrder(value.order); })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "订单加载失败");
      });
    return () => { active = false; };
  }, [orderId, retry]);

  async function cancel() {
    if (!order || cancelling) return;
    setCancelling(true);
    try {
      const answer = await Taro.showModal({title:"取消订单", content:"确定取消订单 " + order.code + "？", confirmText:"取消订单", cancelText:"保留订单"});
      if (!answer.confirm) return;
      setError("");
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
    <View className="page retail-page detail-page">
      <DemoBadge label="技术预览 · 订单状态非正式支付" />
      {error ? <View><Text className="error">{error}</Text>
        {orderId ? <Button className="btn-secondary" onClick={() => setRetry(v=>v+1)}>重新核对订单</Button> : null}
      </View> : !order ? <Text className="retail-sub">正在核对订单…</Text> : null}
      {order ? (
        <>
          <View className="order-banner">
            <Text className="eyebrow">订单号　{order.code}</Text>
            <Text className="retail-head">{order.externalStatus}</Text>
            <View className="order-stages">
              {order.stages?.map(stage => <Text className={"stage-stop" + (stage.reached ? " reached" : "")}
                key={stage.label}>{stage.reached ? "✓ " : ""}{stage.label}</Text>)}
            </View>
          </View>
          <Text className={describePayment(order.paymentStatus, order.paymentStatusLabel).tone === "danger" ? "error" : "warning"}>
            {describePayment(order.paymentStatus, order.paymentStatusLabel).title}
          </Text>
          <Text className="muted">{describePayment(order.paymentStatus, order.paymentStatusLabel).detail}</Text>
          {order.guidance ? <Text className="prose">{order.guidance}</Text> : null}
          <Text className="retail-title">商品明细</Text>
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
            <View className="retail-row"><Text>商品小计</Text><Text>{order.subtotalText}</Text></View>
            <View className="retail-row"><Text>运费</Text><Text>{order.shippingFeeText}</Text></View>
            <View className="receipt-row">
              <Text>订单金额</Text>
              <ServerPrice text={order.totalText} />
            </View>
            <Text className="retail-title">收货信息</Text>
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
          <Text className="retail-title">订单进度</Text>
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

