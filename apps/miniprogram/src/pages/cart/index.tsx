import { checkQuote } from "../../domain/checkout-quote";
import { Button, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { Empty, PageHeading, ServerPrice } from "../../components/ui";
import { ApiError, api, type PreviewValue } from "../../services/api";
import { loadCart, setCartQty, type CartLine } from "../../services/cart";
import { loadSession } from "../../services/session";

export default function CartPage() {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [preview, setPreview] = useState<PreviewValue | null>(null);
  const [error, setError] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);

  const revision = useRef(0);
  async function refresh() {
    const version = ++revision.current;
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
      if (version !== revision.current || loadSession()?.account.id !== session.account.id) return;
      const quote = checkQuote(value, next);
      setPreview(quote);
      if (!quote.sellable && !quote.issues.length) setError("商品暂时无法结算，请核对售价和库存。");
    } catch (cause) {
      if (version !== revision.current) return;
      if (cause instanceof ApiError && (cause.code === "UNAUTHENTICATED" || cause.code === "SESSION_EXPIRED")) {
        setLoggedIn(false);
      }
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
      <PageHeading kicker="购物袋" title="核对这一袋" body="库存和应付金额以服务端报价为准。这台设备只暂存商品。" />
      {lines.length === 0 ? <View>
        <Empty title="购物袋还是空的" />
        <Button className="btn" onClick={() => Taro.switchTab({ url: "/pages/catalog/index" })}>浏览本季豆单</Button>
      </View> : null}
      {lines.map((line) => {
        const priced = preview?.lines.find((item) => item.skuId === line.skuId);
        const issue = preview?.issues.find((item) => item.skuId === line.skuId);
        return (
          <View className="line" key={line.skuId}>
            <View className="line-copy">
              <Text className="line-name">{line.productName}</Text>
              <Text className="muted">{line.skuName}</Text>
              {priced ? <ServerPrice text={priced.lineTotalText} /> : <Text className="muted">{loggedIn ? "金额待服务端报价" : "登录后报价"}</Text>}
              {issue ? <Text className="warning">{issue.message}</Text> : null}
            </View>
            <View className="stepper">
              <Button className="stepper-btn" onClick={() => change(line.skuId, line.quantity - 1)}>
                −
              </Button>
              <Text className="qty">{line.quantity}</Text>
              <Button className="stepper-btn" disabled={line.quantity >= 99} onClick={() => change(line.skuId, Math.min(99, line.quantity + 1))}>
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
