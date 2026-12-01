import { Button, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { DemoBanner, Empty, Notice, ServerPrice, Stock } from "../../components/ui";
import { api, type PreviewValue } from "../../services/api";
import { loadCart, setCartQty, type CartLine } from "../../services/cart";
import { loadSession } from "../../services/session";

export default function CartPage() {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [preview, setPreview] = useState<PreviewValue | null>(null);
  const [error, setError] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);

  async function refresh() {
    const next = loadCart();
    setLines(next);
    const session = loadSession();
    setLoggedIn(Boolean(session));
    setPreview(null);
    setError("");
    if (!session || next.length === 0) return;
    try {
      const value = await api<PreviewValue>("/api/mp/v1/orders/preview", {
        method: "POST",
        data: { items: next.map((item) => ({ skuId: item.skuId, quantity: item.quantity })) },
      });
      setPreview(value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "试算失败");
    }
  }

  useDidShow(() => {
    void refresh();
  });

  function change(skuId: string, quantity: number) {
    setCartQty(skuId, quantity);
    void refresh();
  }

  return (
    <View className="page">
      <DemoBanner label={preview?.demoLabel} />
      <Text className="h1">购物车</Text>
      <Notice>合计以确认订单页的服务器金额为准。购物车存在本机，不会写入数据库。</Notice>
      {lines.length === 0 ? <Empty title="购物车是空的" /> : null}
      {lines.map((line) => {
        const priced = preview?.lines.find((item) => item.skuId === line.skuId);
        return (
          <View className="card" key={line.skuId}>
            <Text className="card-title">{line.productName}</Text>
            <Text className="muted">{line.skuName}</Text>
            <View className="row">
              <ServerPrice text={priced?.unitPriceText || line.unitPriceText} />
              <Stock value={priced?.availability || line.availability} />
            </View>
            {priced ? <Text className="muted">小计 {priced.lineTotalText}</Text> : null}
            <View className="stepper">
              <Button className="stepper-btn" onClick={() => change(line.skuId, line.quantity - 1)}>
                −
              </Button>
              <Text className="qty">{line.quantity}</Text>
              <Button className="stepper-btn" onClick={() => change(line.skuId, Math.min(99, line.quantity + 1))}>
                +
              </Button>
            </View>
          </View>
        );
      })}
      {preview ? (
        <View className="card">
          <View className="row">
            <Text>服务器合计</Text>
            <ServerPrice text={preview.totalText} />
          </View>
        </View>
      ) : null}
      {!loggedIn && lines.length > 0 ? <Text className="muted">登录后才能结算。</Text> : null}
      {error ? <Text className="error">{error}</Text> : null}
      {lines.length > 0 ? (
        <Button
          className="btn"
          onClick={() => {
            if (!loadSession()) {
              Taro.switchTab({ url: "/pages/mine/index" });
              return;
            }
            Taro.navigateTo({ url: "/pages/checkout/index" });
          }}
        >
          去确认订单
        </Button>
      ) : null}
    </View>
  );
}
