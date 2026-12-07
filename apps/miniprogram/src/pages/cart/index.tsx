import { Button, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { DemoBadge, Empty, ServerPrice } from "../../components/ui";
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
      setPreview(
        await api<PreviewValue>("/api/mp/v1/orders/preview", {
          method: "POST",
          data: { items: next.map((item) => ({ skuId: item.skuId, quantity: item.quantity })) },
        }),
      );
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
      <DemoBadge label="售价清单" />
      <Text className="page-title">购物袋</Text>
      <Text className="muted">库存与金额会在登录后由服务器核验；购物袋暂存在这台设备。</Text>
      {lines.length === 0 ? <Empty title="袋子是空的" /> : null}
      {lines.map((line) => {
        const priced = preview?.lines.find((item) => item.skuId === line.skuId);
        return (
          <View className="line" key={line.skuId}>
            <View className="line-copy">
              <Text className="line-name">{line.productName}</Text>
              <Text className="muted">{line.skuName}</Text>
              <ServerPrice text={priced?.lineTotalText || line.unitPriceText} />
            </View>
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
      {error ? <Text className="error">{error}</Text> : null}
      {!loggedIn && lines.length > 0 ? <Text className="hint">登录后确认金额</Text> : null}
      {preview?.issues.map((issue) => (
        <Text className="warning" key={issue.skuId}>{issue.message}</Text>
      ))}
      {lines.length > 0 ? (
        <View className="dock">
          <View>
            <Text className="muted">应付</Text>
            <ServerPrice text={preview?.totalText} />
          </View>
          <Button
            className="btn"
            disabled={loggedIn && !preview?.sellable}
            onClick={() => {
              if (!loadSession()) {
                Taro.switchTab({ url: "/pages/mine/index" });
                return;
              }
              if (!preview?.sellable) return;
              Taro.navigateTo({ url: "/pages/checkout/index" });
            }}
          >
            {!loggedIn ? "登录后结算" : preview?.sellable ? "确认订单" : "暂时不能结算"}
          </Button>
        </View>
      ) : null}
    </View>
  );
}
