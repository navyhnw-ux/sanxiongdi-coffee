import { checkoutScope } from "../../services/checkout-scope";
import { readCheckout } from "../../domain/checkout-attempt";
import { checkQuote } from "../../domain/checkout-quote";
import { Button, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { Empty, Packshot, ServerPrice } from "../../components/ui";
import { ApiError, api, type PreviewValue } from "../../services/api";
import { loadCart, setCartQty, type CartLine } from "../../services/cart";
import { loadSession } from "../../services/session";

export default function CartPage() {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [preview, setPreview] = useState<PreviewValue | null>(null);
  const [error, setError] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);

  const [quoting, setQuoting] = useState(false);
  const [recovery, setRecovery] = useState<"none" | "pending" | "unreadable">("none");
  const revision = useRef(0);
  async function refresh() {
    const version = ++revision.current;
    const next = loadCart();
    setLines(next);
    const session = loadSession();
    setLoggedIn(Boolean(session));
    setPreview(null);
    setError("");
    const scope = checkoutScope();
    setRecovery("none");
    if (scope) {
      try {
        if (readCheckout(Taro, scope)) {
          setRecovery("pending");
          setQuoting(false);
          return;
        }
      } catch {
        setRecovery("unreadable");
        setQuoting(false);
        return;
      }
    }
    setQuoting(!!session && next.length > 0);
    if (!session || next.length === 0) return;
    try {
      const value = await api<PreviewValue>("/api/mp/v1/orders/preview", {
          method: "POST",
          data: { items: next.map((item) => ({ skuId: item.skuId, quantity: item.quantity })) },
        });
      if (version !== revision.current || checkoutScope() !== scope) return;
      const quote = checkQuote(value, next);
      setPreview(quote);
      if (!quote.sellable && !quote.issues.length) setError("商品暂时无法结算，请核对售价和库存。");
    } catch (cause) {
      if (version !== revision.current) return;
      if (cause instanceof ApiError && (cause.code === "UNAUTHENTICATED" || cause.code === "SESSION_EXPIRED")) {
        setLoggedIn(false);
      }
      setError(cause instanceof Error ? cause.message : "试算失败");
    } finally {
      if (version === revision.current) setQuoting(false);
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
    <View className="page retail-page bag-page">
      <View className="retail-row"><Text className="retail-head">购物袋</Text>
        <Button className="plain-action" onClick={() => Taro.switchTab({url:"/pages/catalog/index"})}>继续选豆 →</Button>
      </View>
      <Text className="retail-sub">{lines.length} 种规格　·　共 {lines.reduce((n,l) => n + l.quantity, 0)} 件</Text>
      {recovery !== "none" ? (
        <View className="receipt">
          <Text className="line-name">{recovery === "pending" ? "上次提交的结果待确认" : "暂时无法读取上次提交记录"}</Text>
          <Text className="muted">先查看订单列表，避免重复下单。购物袋里的改动不会影响原单。</Text>
          <Button className="btn" onClick={() => void Taro.switchTab({url:"/pages/orders/index"})}>查看我的订单</Button>
          {recovery === "pending" ? (
            <Button className="plain-action" onClick={() => void Taro.navigateTo({url:"/pages/checkout/index"})}>核对上次提交 →</Button>
          ) : <Button className="plain-action" onClick={() => void refresh()}>重新读取</Button>}
        </View>
      ) : null}
      {recovery === "none" && lines.length === 0 ? <View>
        <Empty title="购物袋还是空的" />
        <Button className="btn" onClick={() => Taro.switchTab({ url: "/pages/catalog/index" })}>浏览本季豆单</Button>
      </View> : null}
      {lines.map((line) => {
        const priced = preview?.lines.find((item) => item.skuId === line.skuId);
        const issue = preview?.issues.find((item) => item.skuId === line.skuId);
        return (
          <View className="bag-line" key={line.skuId}>
            <Packshot productKey={line.productId} />
            <View className="line-copy">
              <Text className="line-name">{line.productName}</Text>
              <Text className="retail-sub">{line.skuName}</Text>
              {priced ? <ServerPrice text={priced.lineTotalText} /> : <Text className="retail-sub">{loggedIn ? "金额待核对" : "登录后报价"}</Text>}
              {issue ? <Text className="warning">{issue.message}</Text> : null}
              <View className="retail-row">
                <View className="stepper">
                  <Button className="stepper-btn" aria-label="减少一件" disabled={line.quantity <= 1} onClick={() => change(line.skuId, line.quantity - 1)}>−</Button>
                  <Text className="qty">{line.quantity}</Text>
                  <Button className="stepper-btn" aria-label="增加一件" disabled={line.quantity >= 99} onClick={() => change(line.skuId, line.quantity + 1)}>+</Button>
                </View>
                <Button className="plain-action" onClick={async () => {
                  const ok = await Taro.showModal({title:"移出购物袋",content:line.productName + " · " + line.skuName,confirmText:"移出"});
                  if (ok.confirm) change(line.skuId, 0);
                }}>移出</Button>
              </View>
            </View>
          </View>
        );
      })}
      {error ? <View className="retail-row"><Text className="error">{error}</Text><Button className="plain-action" onClick={() => void refresh()}>重新报价</Button></View> : null}
      {preview ? <View className="retail-block">
        <View className="retail-row"><Text>商品小计</Text><Text>{preview.subtotalText}</Text></View>
        <View className="retail-row"><Text>运费</Text><Text>{preview.shippingFeeText}</Text></View>
        <Text className="retail-sub">{preview.shippingNote || "最终金额以结算页报价为准。"}</Text>
        {preview.issues.filter(issue => !lines.some(line => line.skuId === issue.skuId)).map((issue, i) =>
          <Text className="warning" key={i}>{issue.message}</Text>)}
      </View> : null}
      {recovery === "none" && lines.length > 0 ? (
        <View className="dock bag-dock">
          <View>
            <Text className="muted">{quoting ? "报价中…" : loggedIn ? "预计应付" : "登录后报价"}</Text>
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
            {!loggedIn ? "登录后结算" : quoting ? "核对库存中" : preview?.sellable ? "确认订单" : "暂时不能结算"}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

