import { Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { Empty, PageHeading, ServerPrice } from "../../components/ui";
import { describePayment } from "../../domain/payment-copy";
import { api, type PublicOrder } from "../../services/api";
import { loadSession } from "../../services/session";

export default function OrdersPage() {
  const [orders, setOrders] = useState<PublicOrder[]>([]);
  const [error, setError] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);

  useDidShow(() => {
    const session = loadSession();
    setLoggedIn(Boolean(session));
    if (!session) {
      setOrders([]);
      return;
    }
    void api<{ items: PublicOrder[] }>("/api/mp/v1/orders")
      .then((value) => {
        setOrders(value.items);
        setError("");
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "订单加载失败");
      });
  });

  return (
    <View className="page">
      <PageHeading kicker="订单" title="你的订单" body="未付款会写明待商家确认，不会显示成微信支付成功。" />
      {!loggedIn ? (
        <View onClick={() => Taro.switchTab({ url: "/pages/mine/index" })}>
          <Empty title="登录后查看订单" body="点此去我的" />
        </View>
      ) : null}
      {error ? (
        <Text className="error" onClick={() => Taro.startPullDownRefresh()}>
          {error}
        </Text>
      ) : null}
      {loggedIn && orders.length === 0 && !error ? <Empty title="还没有订单" /> : null}
      {orders.map((order) => (
        <View
          className="line"
          key={order.id}
          onClick={() => Taro.navigateTo({ url: `/pages/order-detail/index?id=${order.id}` })}
        >
          <View className="line-copy">
            <Text className="line-name">{order.code}</Text>
            <Text className="muted">{order.externalStatus}</Text>
            <Text className="muted">{describePayment(order.paymentStatus, order.paymentStatusLabel).title}</Text>
          </View>
          <ServerPrice text={order.totalText} />
        </View>
      ))}
    </View>
  );
}
