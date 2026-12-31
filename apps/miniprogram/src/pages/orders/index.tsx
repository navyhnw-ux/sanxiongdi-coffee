import { Button, Text, View } from "@tarojs/components";
import Taro, { useDidHide, useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { Empty, ServerPrice } from "../../components/ui";
import { describePayment } from "../../domain/payment-copy";
import { api, type PublicOrder } from "../../services/api";
import { loadSession } from "../../services/session";

export default function OrdersPage() {
  const [orders, setOrders] = useState<PublicOrder[]>([]);
  const [error, setError] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const revision = useRef(0);

  async function refresh() {
    const id = ++revision.current;
    const account = loadSession()?.account.id;
    setLoggedIn(!!account);
    setError("");
    setOrders([]);
    setLoading(!!account);
    if (!account) return;
    try {
      const value = await api<{ items: PublicOrder[] }>("/api/mp/v1/orders");
      if (revision.current !== id || loadSession()?.account.id !== account) return;
      setOrders(value.items);
      setFilter(old => value.items.some(order => order.externalStatus === old) ? old : "");
    } catch (cause) {
      if (revision.current !== id) return;
      setLoggedIn(!!loadSession());
      setError(cause instanceof Error ? cause.message : "订单加载失败");
    } finally {
      if (revision.current === id) setLoading(false);
    }
  }
  useDidShow(() => { void refresh(); });
  useDidHide(() => { revision.current++; setOrders([]); setError(""); setLoading(true); });

  const states = Array.from(new Set(orders.map(order => order.externalStatus).filter(Boolean)));
  const visible = orders.filter(order => !filter || order.externalStatus === filter);
  return (
    <View className="page retail-page orders-page">
      <View className="retail-row">
        <Text className="retail-head">我的订单</Text>
        {loggedIn ? <Button className="plain-action" disabled={loading} onClick={() => void refresh()}>刷新</Button> : null}
      </View>
      {loading ? <Text className="retail-sub">正在读取订单…</Text> : !loggedIn ? <View>
        <Empty title="登录后查看订单" body="使用下单时的微信账号查看进度和物流。" />
        <Button className="btn" onClick={() => Taro.switchTab({url:"/pages/mine/index"})}>去登录</Button>
      </View> : error ? <View><Text className="error">{error}</Text>
        <Button className="btn-secondary" onClick={() => void refresh()}>重新加载</Button>
      </View> : !orders.length ? <View>
        <Empty title="还没有订单" /><Button className="btn" onClick={() => Taro.switchTab({url:"/pages/catalog/index"})}>探索本季豆单</Button>
      </View> : <View>
        <View className="filter-strip">
          {["", ...states].map(state => <Button key={state || "all"} className={"book-tab" + (filter === state ? " chosen" : "")}
            onClick={() => setFilter(state)}>{state || "全部"}</Button>)}
        </View>
        {visible.map(order => (
          <View className="order-slip" key={order.id} onClick={() => Taro.navigateTo({url:"/pages/order-detail/index?id=" + encodeURIComponent(order.id)})}>
            <View className="retail-row">
              <Text className="order-state">{order.externalStatus}</Text>
              <Text className="eyebrow">{order.createdAt?.slice(0,10)}</Text>
            </View>
            <Text className="retail-sub">订单号　{order.code}</Text>
            {order.items?.slice(0,2).map(item => <View className="retail-row slip-item" key={item.skuId}>
              <Text>{item.productName} · {item.name}</Text><Text>× {item.quantity}</Text>
            </View>)}
            {(order.items?.length ?? 0) > 2 ? <Text className="retail-sub">另有 {order.items.length - 2} 种规格</Text> : null}
            <View className="retail-row slip-total">
              <Text className="retail-sub">{describePayment(order.paymentStatus, order.paymentStatusLabel).title}</Text>
              <ServerPrice text={order.totalText} />
            </View>
            <Text className="slip-link">查看详情与物流　→</Text>
          </View>
        ))}
      </View>}
    </View>
  );
}
