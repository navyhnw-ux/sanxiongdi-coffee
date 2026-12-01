import { Button, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { DemoBanner, Empty, ServerPrice } from "../../components/ui";
import { api, type PublicOrder } from "../../services/api";
import { loadSession } from "../../services/session";

export default function OrdersPage() {
  const [orders, setOrders] = useState<PublicOrder[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);

  async function load() {
    const session = loadSession();
    setLoggedIn(Boolean(session));
    if (!session) {
      setOrders([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const value = await api<{ items: PublicOrder[] }>("/api/mp/v1/orders");
      setOrders(value.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "订单加载失败");
    } finally {
      setLoading(false);
    }
  }

  useDidShow(() => {
    void load();
  });

  return (
    <View className="page">
      <DemoBanner />
      <Text className="h1">订单</Text>
      {!loggedIn ? (
        <>
          <Empty title="登录后查看订单" />
          <Button className="btn" onClick={() => Taro.switchTab({ url: "/pages/mine/index" })}>
            去登录
          </Button>
        </>
      ) : null}
      {loading && loggedIn ? <Text className="muted">正在加载</Text> : null}
      {error ? <Text className="error">{error}</Text> : null}
      {error ? (
        <Button className="btn-secondary" onClick={() => void load()}>
          重试
        </Button>
      ) : null}
      {loggedIn && !loading && orders.length === 0 ? <Empty title="还没有订单" /> : null}
      {orders.map((order) => (
        <View
          className="card"
          key={order.id}
          onClick={() => Taro.navigateTo({ url: `/pages/order-detail/index?id=${order.id}` })}
        >
          <View className="row">
            <Text className="card-title">{order.code}</Text>
            <Text>{order.externalStatus}</Text>
          </View>
          <ServerPrice text={order.totalText} />
          <Text className="muted">{order.paymentStatusLabel}</Text>
        </View>
      ))}
    </View>
  );
}
