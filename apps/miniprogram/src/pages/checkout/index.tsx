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
import { storefrontStorageKey } from "../../services/storefront";
import { finishCheckout, protectCheckout, readCheckout, type CheckoutAttempt } from "../../domain/checkout-attempt";

function currentScope() {
  const session = loadSession();
  return session ? attemptStorageKey(session.account.id) : null;
}

function attemptStorageKey(accountId: string) {
  return storefrontStorageKey(`mp-checkout-v1:${TARO_APP_API_BASE}:${accountId}`);
}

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
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function changedScope() {
    ++quoteVersion.current;
    quotedScope.current = null;
    setPreview(null);
    setAddress(null);
    setAttempt(null);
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
    const scope = currentScope();
    quotedScope.current = null;
    if (!scope) {
      Taro.switchTab({ url: "/pages/mine/index" });
      return;
    }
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
      const selected = addresses.items.find((item) => item.isDefault) ?? addresses.items[0] ?? null;
      const value = await api<PreviewValue>("/api/mp/v1/orders/preview", {
        method: "POST",
        data: {
          items,
          addressId: selected?.id,
        },
      });
      if (version !== quoteVersion.current) return;
      if (scope !== currentScope()) return changedScope();
      const quote = checkQuote(value, items);
      if (!quote.sellable) setError("商品暂时无法结算，请返回购物袋核对售价和库存。");
      quotedScope.current = scope;
      setAddress(selected);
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
    setError("");
    if (quotedScope.current !== scope) setNote("");
    setLoading(true);
    const session = loadSession();
    if (session) {
      try {
        const stored = readCheckout(Taro, attemptStorageKey(session.account.id));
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
    if (loading || inFlight.current) return;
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
    const storageKey = attemptStorageKey(session.account.id);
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

  const blocked = loading || submitting || (!completedOrderId && !attempt && (!preview?.sellable || !address));

  return (
    <View className="page">
      <PageHeading kicker="结算" title="确认订单" />
      <Text className="muted">{describePayment("offline_pending").detail}</Text>
      {attempt && !preview ? (
        <View className="receipt">
          <Text className="line-name">有一笔提交待确认</Text>
          <Text className="muted">再提交仍用刚才的商品、地址和金额。服务端是否收成同一笔，要以订单列表为准。</Text>
        </View>
      ) : loading ? (error ? null : <Text className="muted">正在获取订单报价…</Text>) : !preview && error ? (
        <Button className="btn-secondary" onClick={() => void load()}>重新获取报价</Button>
      ) : !address ? (
        <View>
          <Empty title="还没有收货地址" />
          <Button className="btn-secondary" onClick={() => void Taro.navigateTo({ url: "/pages/address/index" })}>管理收货地址</Button>
        </View>
      ) : (
        <View className="line" onClick={() => { if (!attempt) void Taro.navigateTo({ url: "/pages/address/index" }); }}>
          <View className="line-copy">
            <Text className="line-name">
              {address.name} {address.phone}
            </Text>
            <Text className="muted">
              {address.province}
              {address.city}
              {address.district}
              {address.detail}
            </Text>
          </View>
          <Text className="chev">›</Text>
        </View>
      )}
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
        disabled={Boolean(attempt)}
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
