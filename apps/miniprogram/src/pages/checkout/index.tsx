import { checkQuote } from "../../domain/checkout-quote";
import { Button, Text, Textarea, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { Empty, PageHeading, ServerPrice } from "../../components/ui";
import { gateCheckout, submitOutcome } from "../../domain/failure";
import { retryLeavesOrderUnconfirmed } from "../../domain/product-media";
import { describePayment } from "../../domain/payment-copy";
import { ApiError, api, newIdempotencyKey, type AddressItem, type PreviewValue } from "../../services/api";
import { clearCart, loadCart } from "../../services/cart";
import { loadSession } from "../../services/session";
import { checkoutScope as currentScope } from "../../services/checkout-scope";
import { deliveryAddress, type DeliveryChoice } from "../../domain/checkout-address";
import { finishCheckout, protectCheckout, readCheckout, type CheckoutAttempt } from "../../domain/checkout-attempt";

function cartItems() {
  return loadCart().map(({ skuId, quantity }) => ({ skuId, quantity }));
}

export default function CheckoutPage() {
  const inFlight = useRef(false);
  const quotedScope = useRef<string | null>(null);
  const quoteVersion = useRef(0);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState<CheckoutAttempt | null>(null);
  const [quotedItems, setQuotedItems] = useState<CheckoutAttempt["data"]["items"]>([]);
  const [completedOrderId, setCompletedOrderId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewValue | null>(null);
  const [address, setAddress] = useState<AddressItem | null>(null);
  const choice = useRef<DeliveryChoice | null>(null);
  const [options, setOptions] = useState<AddressItem[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function changedScope() {
    ++quoteVersion.current;
    quotedScope.current = null;
    setPreview(null);
    setAddress(null);
    setOptions([]);
    setChoosing(false);
    setAttempt(null);
    choice.current = null;
    setNote("");
    setCompletedOrderId(null);
    setLoading(true);
    setError("登录或店铺已变化，请返回原账号、原店铺核对订单。");
  }

  async function load(notice = "") {
    const version = ++quoteVersion.current;
    setLoading(true);
    setPreview(null);
    setAddress(null);
    setOptions([]);
    setChoosing(false);
    const scope = currentScope();
    quotedScope.current = null;
    if (!scope) {
      Taro.switchTab({ url: "/pages/mine/index" });
      return;
    }
    if (choice.current?.scope !== scope) choice.current = null;
    const items = cartItems();
    if (items.length === 0) {
      setLoading(false);
      setError("购物袋是空的");
      return;
    }
    setError(notice);
    try {
      const addresses = await api<{ items: AddressItem[] }>("/api/mp/v1/addresses");
      if (version !== quoteVersion.current) return;
      if (scope !== currentScope()) return changedScope();
      const selected = deliveryAddress(addresses.items, scope, choice.current);
      setOptions(addresses.items);
      setAddress(selected);
      quotedScope.current = scope;
      if (!selected) {
        if (addresses.items.length) {
          setChoosing(true);
          setError("原地址已失效，请重新选择收货地址。");
        }
        return;
      }
      choice.current = { scope, id: selected.id };
      const value = await api<PreviewValue>("/api/mp/v1/orders/preview", {
        method: "POST",
        data: {
          items,
          addressId: selected.id,
        },
      });
      if (version !== quoteVersion.current) return;
      if (scope !== currentScope()) return changedScope();
      const quote = checkQuote(value, items);
      if (!quote.sellable) setError("商品暂时无法结算，请返回购物袋核对售价和库存。");
      setQuotedItems(items);
      setPreview(quote);
    } catch (cause) {
      if (version === quoteVersion.current) setError(cause instanceof Error ? cause.message : "试算失败");
    } finally {
      if (version === quoteVersion.current) setLoading(false);
    }
  }

  useDidShow(() => {
    const scope = currentScope();
    if (inFlight.current) {
      if (quotedScope.current !== scope) changedScope();
      return;
    }
    if (completedOrderId && scope && scope === quotedScope.current) return;
    ++quoteVersion.current;
    setCompletedOrderId(null);
    setAttempt(null);
    setPreview(null);
    setAddress(null);
    setOptions([]);
    setChoosing(false);
    setError("");
    if (quotedScope.current !== scope) setNote("");
    setLoading(true);
    if (scope) {
      try {
        const stored = readCheckout(Taro, scope);
        if (stored) {
          quotedScope.current = scope;
          setNote(stored.data.buyerNote);
          setAttempt(stored);
          setLoading(false);
          return;
        }
      } catch {
        setError("无法读取待确认订单，请先到订单列表核对。");
        return;
      }
    }
    void load();
  });

  function openOrder(id: string) {
    void Taro.redirectTo({ url: `/pages/order-detail/index?id=${encodeURIComponent(id)}` })
      .catch(() => setError("订单已提交。请重试打开订单，或到订单列表查看。"));
  }

  async function submit() {
    const session = loadSession();
    if (loading || choosing || inFlight.current) return;
    if (quotedScope.current !== currentScope()) return changedScope();
    const gate = gateCheckout({
      inFlight: inFlight.current,
      completed: Boolean(completedOrderId),
      loggedIn: Boolean(session),
      hasAttempt: Boolean(attempt),
      cartMatchesQuote: JSON.stringify(cartItems()) === JSON.stringify(quotedItems),
      sellable: Boolean(preview?.sellable),
      hasAddress: Boolean(address),
    });
    if (gate === "busy") return;
    if (gate === "reopen" && completedOrderId) {
      openOrder(completedOrderId);
      return;
    }
    if (gate === "login" || !session) {
      void Taro.switchTab({ url: "/pages/mine/index" });
      return;
    }
    const storageKey = currentScope();
    if (!storageKey) return changedScope();
    if (attempt && attempt.storageKey !== storageKey) return;
    if (gate === "stale-cart") {
      await load("购物袋已更新，请核对最新报价后再提交。");
      return;
    }
    if (gate === "blocked") return;

    const current = attempt ?? (preview?.sellable && address ? {
      storageKey,
      key: newIdempotencyKey("ord"),
      data: {
        items: quotedItems,
        addressId: address.id,
        buyerNote: note,
        expectedTotalMinor: preview.totalMinor,
      },
    } : null);
    if (!current) return;
    try {
      protectCheckout(Taro, storageKey, current);
    } catch {
      setError("无法核对本机记录，请先查看订单列表，再重新进入结算。");
      return;
    }
    inFlight.current = true;
    setAttempt(current);
    setSubmitting(true);
    setError("");
    let orderId: string;
    try {
      const value = await api<{ order: { id: string } }>("/api/mp/v1/orders", {
        method: "POST",
        idempotencyKey: current.key,
        data: current.data,
      });
      if (!value?.order?.id) throw new Error("订单结果缺少编号");
      orderId = value.order.id;
    } catch (cause) {
      if (currentScope() !== storageKey) return changedScope();
      const code = cause instanceof ApiError ? cause.code : "NETWORK";
      const outcome = submitOutcome(code);
      const detail = cause instanceof Error ? cause.message : "请求失败";
      if (outcome === "reload-quote") {
        try {
          if (!finishCheckout(Taro, current)) throw Error("待核对记录已变更");
        } catch {
          setError("无法更新待确认订单，请检查设备存储后重试。");
          return;
        }
        setAttempt(null);
        await load(detail);
      } else if (outcome === "sign-in") {
        setError("登录已失效。请重新登录，并先到订单列表看有没有这一笔。");
      } else if (outcome === "check-orders") {
        setError(detail);
      } else {
        setError(retryLeavesOrderUnconfirmed(detail));
      }
      return;
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }

    if (currentScope() !== storageKey) return changedScope();
    setCompletedOrderId(orderId);
    try {
      if (finishCheckout(Taro, current) && JSON.stringify(cartItems()) === JSON.stringify(current.data.items)) clearCart();
    } catch {
      setError("订单已建立，请先核对订单列表及购物袋。");
    }
    openOrder(orderId);
  }

  const blocked = loading || choosing || submitting || (!completedOrderId && !attempt && (!preview?.sellable || !address));

  return (
    <View className="page retail-page bag-page">
      <PageHeading kicker="结算" title="确认订单" />
      <Text className="muted">{describePayment("offline_pending").detail}</Text>
      {completedOrderId ? <Text className="line-name">已收到订单，请查看订单详情。</Text> : attempt ? (
        <View className="receipt">
          <Text className="line-name">有一笔提交待确认</Text>
          <Text className="muted">请先查订单。重试会沿用原商品、地址和金额，不会提交当前购物袋。</Text>
        </View>
      ) : loading ? (error ? null : <Text className="muted">正在核对地址和运费…</Text>) : !preview && error && !options.length ? (
        <Button className="btn-secondary" onClick={() => void load()}>重新获取报价</Button>
      ) : !options.length ? (
        <View>
          <Empty title="还没有收货地址" />
          <Button className="btn-secondary" onClick={() => void Taro.navigateTo({ url: "/pages/address-edit/index" })}>新增收货地址</Button>
        </View>
      ) : (
        <View className="retail-block">
          <View className="retail-row">
            <Text className="line-name">收货地址</Text>
            <Button className="plain-action" onClick={() => void Taro.navigateTo({ url: "/pages/address/index" })}>管理地址</Button>
          </View>
          {(choosing ? options : address ? [address] : []).map(item => (
            <View className="line" key={item.id}>
              <View className="line-copy">
                <Text className="line-name">{item.name}　{item.phone}</Text>
                <Text className="muted">{item.province}{item.city}{item.district}{item.detail}</Text>
                {item.isDefault ? <Text className="retail-sub">默认地址</Text> : null}
              </View>
              {choosing ? (
                <Button className="plain-action" onClick={() => {
                  const scope = currentScope();
                  if (!scope || scope !== quotedScope.current) return changedScope();
                  choice.current = { scope, id: item.id };
                  void load();
                }}>{item.id === address?.id ? "保留" : "选用"}</Button>
              ) : options.length > 1 ? (
                <Button className="plain-action" onClick={() => setChoosing(true)}>更换</Button>
              ) : null}
            </View>
          ))}
          {!preview && address && !choosing ? <Button className="btn-secondary" onClick={() => void load()}>重新获取报价</Button> : null}
        </View>
      )}
      {(attempt || (loading && error)) && !submitting ? <Button className="plain-action" onClick={() => void Taro.switchTab({url:"/pages/orders/index"})}>查看我的订单 →</Button> : null}
      {preview?.lines.map((line) => (
        <View className="line" key={line.skuId}>
          <View className="line-copy">
            <Text className="line-name">{line.productName}</Text>
            <Text className="muted">
              {line.name} × {line.quantity}
            </Text>
          </View>
          <ServerPrice text={line.lineTotalText} />
        </View>
      ))}
      {preview ? (
        <View className="receipt">
          <View className="receipt-row">
            <Text className="muted">商品</Text>
            <Text className="price">{preview.subtotalText}</Text>
          </View>
          <View className="receipt-row">
            <Text className="muted">运费</Text>
            <Text className="price">{preview.shippingFeeText}</Text>
          </View>
          {preview.shippingNote ? <Text className="muted">{preview.shippingNote}</Text> : null}
          <View className="receipt-row">
            <Text>应付</Text>
            <ServerPrice text={preview.totalText} />
          </View>
        </View>
      ) : null}
      <Textarea
        className="textarea"
        value={note}
        maxlength={120}
        disabled={Boolean(attempt) || submitting}
        placeholder="备注，选填"
        onInput={(event) => setNote(event.detail.value)}
      />
      {error ? <Text className="error">{error}</Text> : null}
      <View className="dock">
        <View>
          <Text className="muted">应付</Text>
          <ServerPrice text={preview?.totalText ?? (attempt ? `¥${(attempt.data.expectedTotalMinor / 100).toFixed(2)}` : undefined)} />
        </View>
        <Button
          className="btn"
          {...(blocked ? { disabled: true } : {})}
          {...(submitting ? { loading: true } : {})}
          onClick={() => void submit()}
        >
          {submitting ? "提交中" : completedOrderId ? "查看订单" : attempt ? "重试本次提交" : "提交预订单"}
        </Button>
      </View>
    </View>
  );
}
