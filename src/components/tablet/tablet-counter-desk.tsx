"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { listOfficialMenuSkus } from "@/domain/mp/catalog-map";
import { findMenuSku } from "@/domain/mp/menu-catalog";
import { formatCnyMinor } from "@/domain/mp/money";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { createStableIdempotencyKey } from "@/lib/idempotency-key";
import {
  COUNTER_PAYMENT_LABEL,
  reconcileUnconfirmedCreate,
  assessBagWeight,
  blockNewSale,
  classifyCreateResponse,
  confirmCanContinue,
  counterOrderNotes,
  counterDisplayPrice,
  type CounterBinding,
  counterStudioHeaders,
  nextSettlementStep,
  prepareCounterSettlement,
  weightSourceLabel,
  type CounterAttempt,
  type MenuMappingRow,
  type ReleasedLot,
  type WeightSource,
} from "@/lib/tablet-counter";
import { restoreCounterAttempt, persistCounterAttempt } from "@/lib/tablet-attempt-storage";
import { canSettleCounter } from "@/lib/tablet-scene";
import { peripheralLabel, streamScaleReadings, type PeripheralLink, type ScalePort } from "@/lib/tablet-peripherals";
import { DemoBadge } from "@/components/ui/demo-badge";
import { TabletAlert } from "./tablet-states";
import { TabletButton } from "./ui/tablet-controls";
import { useTabletSession } from "./tablet-session";

type CustomerOpt = { id: string; name: string; isDemo: boolean };

export function TabletCounterDesk({
  customers,
  lots,
  initialSkuId,
  snapshot,
}: {
  customers: CustomerOpt[];
  lots: ReleasedLot[];
  initialSkuId?: string;
  snapshot?: { studio: string; mappings: Record<string, CounterBinding>;
    today: { orders: number; bags: number; salesMinor: number } };
}) {
  const session = useTabletSession();
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const catalog = useMemo(() => listOfficialMenuSkus(), []);
  const [selectedLot, setSelectedLot] = useState("");
  const [localMappings, setMappings] = useState<Record<string, MenuMappingRow>>({});
  const [mapError, setMapError] = useState<string | null>(null);
  const [skuId, setSkuId] = useState(initialSkuId && findMenuSku(initialSkuId) ? initialSkuId : catalog[0]?.mpSkuId ?? "");
  const [quantity, setQuantity] = useState(1);
  const [customerId, setCustomerId] = useState(customers.find((item) => !item.isDemo)?.id ?? "");
  const [reading, setReading] = useState("");
  const [source, setSource] = useState<WeightSource | null>(null);
  const [stable, setStable] = useState(false);
  const [device, setDevice] = useState("电子秤未连接");
  const [link, setLink] = useState<PeripheralLink>("disconnected");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ studioId: string; attempt: CounterAttempt | null } | null>(null);
  const inFlight = useRef(false);
  const scaleConnection = useRef<AbortController | null>(null);
  const { studioId } = session;
  const mappings = snapshot ? snapshot.mappings : localMappings;
  const loaded = (!snapshot || snapshot.studio === studioId) && studioId !== null && saved?.studioId === studioId;
  const attempt = loaded ? saved.attempt : null;
  const contextReady = !refreshing && loaded && session.phase === "ready" && session.online;
  const canOperate = contextReady && canSettleCounter(session.role) && session.canUse("counter");
  const [allowSameKeyRetry, setAllowSameKeyRetry] = useState(false);

  useEffect(() => {
    if (!studioId) return;
    const timer = window.setTimeout(() => {
      setAllowSameKeyRetry(false);
      setReceipt(null);
      try {
        setSaved({ studioId, attempt: restoreCounterAttempt(sessionStorage, studioId) });
        setError(null);
      } catch {
        setSaved(null);
        setError("无法读取本机结算记录。请先核对现场订单，恢复存储后重新加载。");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [studioId]);

  useEffect(() => {
    if (!studioId || snapshot) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/studio/mp-catalog/mappings", {
          signal: controller.signal,
          headers: counterStudioHeaders(studioId),
          cache: "no-store",
        });
        const body = (await response.json()) as {
          ok?: boolean;
          value?: { items?: MenuMappingRow[]; note?: string };
          error?: { message?: string };
        };
        if (!response.ok || !body.ok) {
          setMapError(body.error?.message || body.value?.note || "规格绑定没有读到。未绑定的规格不能结算。");
          return;
        }
        const next: Record<string, MenuMappingRow> = {};
        for (const item of body.value?.items ?? []) next[item.mpSkuId] = item;
        setMappings(next);
        setMapError(body.value?.note ?? null);
      } catch {
        if (!controller.signal.aborted) setMapError("规格绑定没有读到。未绑定的规格不能结算。");
      }
    })();
    return () => controller.abort();
  }, [studioId, snapshot]);

  const row = useMemo<MenuMappingRow | null>(() => {
    const menu = findMenuSku(skuId);
    if (!menu) return null;
    const bound = mappings[skuId];
    return {
      mpSkuId: menu.skuId,
      productName: menu.product.name,
      skuName: menu.name,
      netWeightGrams: menu.netWeightGrams,
      unitLabel: menu.unitLabel,
      priceMinor: bound?.priceMinor ?? 0,
      mapped: Boolean(bound?.mapped && bound.internalSkuId && bound.netWeightGrams === menu.netWeightGrams && bound.unitLabel === menu.unitLabel),
      internalProductId: bound?.internalProductId ?? null,
      internalSkuId: bound?.internalSkuId ?? null,
    };
  }, [mappings, skuId]);

  const displayPrice = counterDisplayPrice(skuId, mappings[skuId]);
  const readingGrams = reading.trim() === "" ? null : Number(reading);
  const weight = row
    ? assessBagWeight({
        netWeightGrams: row.netWeightGrams,
        readingGrams: Number.isFinite(readingGrams) ? readingGrams : null,
        source,
        stable: source === "serial" ? stable : true,
      })
    : null;
  const matchingLots = lots.filter(lot => !lot.isDemo && lot.skuId === row?.internalSkuId);
  const saleLots = selectedLot ? matchingLots.filter(lot => lot.id === selectedLot) : matchingLots;
  function selectSku(id: string) {
    if (id === skuId) return;
    setSelectedLot("");
    setSkuId(id);
    setReading("");
    setSource(null);
    setStable(false);
  }
  const prepared = prepareCounterSettlement({
    row,
    quantityBags: quantity,
    lots: saleLots,
    customerId,
    readingGrams: Number.isFinite(readingGrams) ? readingGrams : null,
    source,
    stable: source === "serial" ? stable : true,
    roleCanWrite: canOperate,
  });
  const blocked = blockNewSale(attempt);

  useEffect(() => () => scaleConnection.current?.abort(), []);

  async function connectScale() {
    if (scaleConnection.current) return;
    const serial = (navigator as Navigator & {
      serial?: { requestPort: () => Promise<ScalePort> };
    }).serial;
    if (!serial) {
      setLink("error");
      setDevice("此浏览器不能打开串口。请手动录入重量。");
      return;
    }
    const connection = new AbortController();
    scaleConnection.current = connection;
    setLink("connecting");
    try {
      const port = await serial.requestPort();
      if (connection.signal.aborted) return;
      await streamScaleReadings(port, (reading) => {
        setReading(String(reading.grams));
        setSource("serial");
        setStable(reading.stable);
        setLink("connected");
        setDevice(reading.stable ? "读数稳定" : "读数未稳定");
      }, connection.signal);
      if (connection.signal.aborted) return;
      setStable(false);
      setLink("disconnected");
      setDevice("电子秤已断开。可重新连接或手动录入。");
    } catch {
      if (connection.signal.aborted) return;
      setStable(false);
      setLink("error");
      setDevice("电子秤没有连上。可以改为手动录入重量。");
    } finally {
      scaleConnection.current = null;
    }
  }

  function remember(next: CounterAttempt | null) {
    if (!studioId) return false;
    try {
      persistCounterAttempt(sessionStorage, studioId, next);
      setSaved({ studioId, attempt: next });
      return true;
    } catch {
      setSaved(null);
      setError("无法安全保存结算进度。请先核对现场订单，恢复本机存储后重新加载。");
      return false;
    }
  }

  async function lookupAttempt() {
    if (!attempt?.clientKey || !canOperate || inFlight.current) return;
    if (!attempt.draft || attempt.draft.studioId !== studioId) {
      setError("请先切回原订单所属工作室。");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/orders", { cache: "no-store", headers: counterStudioHeaders(attempt.draft.studioId) });
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        value?: Array<{ id: string; notes: string | null }>;
      } | null;
      const decision = reconcileUnconfirmedCreate({
        clientKey: attempt.clientKey,
        queryOk: response.ok && body?.ok === true,
        orders: body?.value ?? [],
      });
      if (decision.action === "resume") {
        const open: CounterAttempt = { ...attempt, phase: "open", orderId: decision.orderId };
        if (!remember(open)) return;
        setAllowSameKeyRetry(false);
        setError("已找到原来的订单。请继续这一单，不要新开。");
        return;
      }
      if (decision.action === "hold") {
        setAllowSameKeyRetry(false);
        setError(decision.reason);
        return;
      }
      setAllowSameKeyRetry(Boolean(attempt.draft));
      setError("订单列表未找到原单。只有已保存原始请求的订单才能安全重试。");
    } catch {
      setError("订单列表没有读到。先不要再开一单。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function settle() {
    if (inFlight.current) return;
    if (attempt?.phase === "settled") return;
    const stop = blockNewSale(attempt);
    if (stop) {
      setError(stop);
      return;
    }
    const plan = prepareCounterSettlement({
      row,
      quantityBags: quantity,
      lots: saleLots,
      customerId,
      readingGrams: Number.isFinite(readingGrams) ? readingGrams : null,
      source,
      stable: source === "serial" ? stable : true,
      roleCanWrite: canOperate,
    });
    if (!plan.ok || !source) {
      setError(plan.ok ? "还没有重量。" : plan.reason);
      return;
    }
    if (!session.studioId) return;
    const clientKey = createStableIdempotencyKey("tablet-req");
    const pending: CounterAttempt = {
      phase: "creating",
      orderId: null,
      clientKey,
      reserveKey: createStableIdempotencyKey("tablet-reserve"),
      shipKey: createStableIdempotencyKey("tablet-ship"),
      draft: {
        studioId: session.studioId,
        quantityBags: plan.quote.quantityBags,
        finishedLotId: plan.lot.id,
        productName: plan.quote.productName,
        body: JSON.stringify({
          customerId,
          notes: counterOrderNotes({
            productName: plan.quote.productName,
            skuName: plan.quote.skuName,
            quantityBags: plan.quote.quantityBags,
            readingGrams: Number(reading),
            source,
            lotCode: plan.lot.lotCode,
            clientKey,
          }),
          items: [{
            skuId: plan.quote.internalSkuId,
            quantityBags: plan.quote.quantityBags,
            unitPriceMinor: plan.quote.unitPriceMinor,
          }],
          isDemo: false,
        }),
      },
    };
    await submitDraft(pending);
  }

  async function submitDraft(attempt: CounterAttempt) {
    const draft = attempt.draft;
    if (inFlight.current || !draft || draft.studioId !== studioId || !canOperate) {
      setError("请先连接网络并切回原订单所属工作室。");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setReceipt(null);
    setAllowSameKeyRetry(false);
    const pending: CounterAttempt = { ...attempt, phase: "creating" };
    try {
      if (!remember(pending)) return;
      const response = await fetch("/api/tablet/counter/orders", {
        method: "POST",
        headers: counterStudioHeaders(draft.studioId, { "content-type": "application/json", "idempotency-key": pending.clientKey }),
        body: draft.body,
      });
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        value?: { order?: { id?: string } };
        error?: { code?: string; message?: string };
      } | null;
      const outcome = classifyCreateResponse({
        networkError: false,
        httpStatus: response.status,
        ok: body?.ok === true,
      });
      if (outcome !== "created" || !body?.value?.order?.id) {
        const failed = outcome === "rejected" && [400, 404, 422].includes(response.status);
        if (!remember(failed ? { ...pending, phase: "failed" } : { ...pending, phase: "unconfirmed" })) return;
        setError(
          failed || response.status === 403
            ? explainDomainError(body?.error?.code, body?.error?.message) || explainHttpFailure(response.status)
            : "结算结果未确认。请到现场订单核对，不要再次提交。",
        );
        return;
      }
      const orderId = body.value.order.id;
      const open: CounterAttempt = { ...pending, phase: "open", orderId };
      if (!remember(open)) return;
      try {
        await continueOpen(open);
      } catch {
        setError("订单已建立，履约结果待核对。请继续这一单。");
      }
    } catch {
      if (!remember({ ...pending, phase: "unconfirmed" })) return;
      setError("网络断开，结算结果未确认。请到现场订单核对，不要再次提交。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function continueOpen(current: CounterAttempt) {
    if (!current.orderId || !current.draft || current.draft.studioId !== studioId || !canOperate) return;
    const { quantityBags, finishedLotId, productName } = current.draft;
    const headers = counterStudioHeaders(current.draft.studioId, { "content-type": "application/json" });
    const detailRes = await fetch(`/api/orders/${current.orderId}`, { cache: "no-store", headers });
    const detail = (await detailRes.json()) as {
      ok?: boolean;
      value?: {
        order: { status: "draft" | "confirmed" | "partially_shipped" | "completed" | "cancelled" };
        items: Array<{ id: string; reservedBags: number; shippedBags: number }>;
      };
      error?: { message?: string };
    };
    if (!detailRes.ok || !detail.ok || !detail.value) {
      setError(detail.error?.message || "订单已建立，但明细没有读到。请到现场订单核对。");
      return;
    }
    const item = detail.value.items[0];
    if (!item) {
      setError("订单没有商品行。请到现场订单核对，不要重新开单。");
      return;
    }
    const step = nextSettlementStep({
      orderStatus: detail.value.order.status,
      reservedBags: item.reservedBags,
      shippedBags: item.shippedBags,
      quantityBags,
    });
    if (typeof step !== "string") {
      setError(step.blocked);
      return;
    }
    if (step === "done") {
      if (!remember({ ...current, phase: "settled" })) return;
      setReceipt(`${productName} 已出库。收款：${COUNTER_PAYMENT_LABEL}。`);
      startRefresh(() => router.refresh());
      return;
    }
    if (step === "confirm") {
      const confirmRes = await fetch(`/api/tablet/counter/orders/${current.orderId}/confirm`, { method: "POST", headers });
      const confirmBody = (await confirmRes.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (!confirmCanContinue({ ok: confirmBody?.ok === true, message: confirmBody?.error?.message ?? "" })) {
        setError(confirmBody?.error?.message || "订单确认失败。请到现场订单核对。");
        return;
      }
    }
    if (step === "confirm" || step === "reserve" || step === "ship") {
      const reserveRes = await fetch(`/api/tablet/counter/orders/${current.orderId}/reserve`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          orderItemId: item.id,
          finishedLotId,
          quantityBags,
          idempotencyKey: current.reserveKey,
          replayOnly: step === "ship",
        }),
      });
      const reserveBody = (await reserveRes.json().catch(() => null)) as {
        ok?: boolean;
        value?: { reservationId?: string };
        error?: { code?: string; message?: string };
      } | null;
      if (!reserveRes.ok || !reserveBody?.ok || !reserveBody.value?.reservationId) {
        setError(
          explainDomainError(reserveBody?.error?.code, reserveBody?.error?.message) ||
            "预留没有完成。库存未扣减。请核对后用同一单继续，不要重新开单。",
        );
        return;
      }
      const shipRes = await fetch("/api/tablet/counter/shipments", {
        method: "POST",
        headers,
        body: JSON.stringify({
          orderId: current.orderId,
          lines: [
            {
              orderItemId: item.id,
              finishedLotId,
              reservationId: reserveBody.value.reservationId,
              quantityBags,
            },
          ],
          idempotencyKey: current.shipKey,
          notes: "现场出库",
          isDemo: false,
        }),
      });
      const shipBody = (await shipRes.json().catch(() => null)) as {
        ok?: boolean;
        error?: { code?: string; message?: string };
      } | null;
      if (!shipRes.ok || !shipBody?.ok) {
        setError(
          explainDomainError(shipBody?.error?.code, shipBody?.error?.message) ||
            "出库没有完成。请用同一单继续，不要重新开单。",
        );
        return;
      }
    }
    if (!remember({ ...current, phase: "settled" })) return;
    setReceipt(`${productName} 已出库。收款：${COUNTER_PAYMENT_LABEL}。`);
    startRefresh(() => router.refresh());
  }

  if (snapshot && session.studioId && session.studioId !== snapshot.studio) {
    return <p role="alert">工作室已切换，请重新打开称重销售台。</p>;
  }
  return (
    <div className="tablet-counter">
      <section className="border border-border bg-bg-elevated" aria-label="官方价目">
        <input
          className="min-h-11 w-full border-b border-border bg-background px-3"
          value={query}
          aria-label="搜索商品"
          placeholder="搜索商品"
          onChange={(event) => setQuery(event.target.value.trim())}
        />
        {catalog.filter((sku) => !query || sku.productName.includes(query) || sku.skuName.includes(query)).map((sku) => {
          const selected = sku.mpSkuId === skuId;
          const binding = mappings[sku.mpSkuId];
          const price = counterDisplayPrice(sku.mpSkuId, binding);
          return (
            <button
              key={sku.mpSkuId}
              type="button"
              className={selected ? "tablet-sku-row is-selected" : "tablet-sku-row"}
              aria-pressed={selected}
              onClick={() => selectSku(sku.mpSkuId)}
            >
              <span>
                {sku.productName}
                <small> {sku.skuName}</small>
              </span>
              <span className="font-num tabular-nums">
                {price !== null ? formatCnyMinor(price) : binding?.mapped ? "待核价" : "待关联库存"}
              </span>
            </button>
          );
        })}
      </section>
      <section className="tablet-counter-panel" aria-label="称重与规格">
        <h1 className="text-lg font-medium">{row ? row.productName : "选择规格"}</h1>
        <div className="flex flex-wrap gap-2">
          {catalog.filter((sku) => row && sku.productName === row.productName).map((sku) => (
            <button
              key={sku.mpSkuId}
              type="button"
              className={sku.mpSkuId === skuId ? "tablet-button is-primary" : "tablet-button"}
              onClick={() => selectSku(sku.mpSkuId)}
            >
              {sku.skuName}
            </button>
          ))}
        </div>
        {row ? (
          <p className="font-num text-2xl tabular-nums">
            {displayPrice !== null ? formatCnyMinor(displayPrice * quantity) : "暂无有效报价"}
            <span className="ml-2 text-sm text-text-secondary">
              {quantity} {row.unitLabel} · 标称 {row.netWeightGrams} g
            </span>
          </p>
        ) : null}
        <div className="flex gap-2">
          <button type="button" className="min-w-11 border border-border" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="减少袋数">−</button>
          <span className="font-num min-w-12 text-center text-xl tabular-nums">{quantity}</span>
          <button type="button" className="min-w-11 border border-border" onClick={() => setQuantity((value) => value + 1)} aria-label="增加袋数">+</button>
        </div>
        <label className="flex flex-col gap-1 text-sm">成品批次
          <select className="border border-border bg-background px-2" value={selectedLot}
            onChange={e => setSelectedLot(e.target.value)}>
            <option value="">{matchingLots.length ? "自动选择足量批次" : "暂无可售批次"}</option>
            {matchingLots.map(lot => <option key={lot.id} value={lot.id} disabled={lot.availableBags < quantity}>
              {lot.lotCode} · 可售 {lot.availableBags} 袋
            </option>)}
          </select>
        </label>
        <p className="text-sm">{link === "manual" ? "电子秤未连接 · 手动录入" : `电子秤 ${peripheralLabel(link)} · ${weightSourceLabel(source)}`}</p>
        {link !== "manual" && device !== "电子秤未连接" && <p className="text-sm">{device}</p>}
        <label className="flex flex-col gap-1 text-sm">
          单袋重量（克） · 可手动录入
          <input
            className="border border-border bg-background px-3 tabular-nums"
            inputMode="decimal"
            value={reading}
            onChange={(event) => {
              scaleConnection.current?.abort();
              setReading(event.target.value);
              setSource("manual");
              setStable(true);
              setLink("manual");
            }}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="border border-border px-3" onClick={() => void connectScale()}>连接电子秤</button>
        </div>
      </section>
      <section className="tablet-counter-panel tablet-counter-pay" aria-label="订单与结算">
        {refreshing ? <p role="status">正在刷新库存与销售统计…</p> : snapshot && <p className="text-sm tabular-nums">今日新建并完成 {snapshot.today.orders} 单 · {snapshot.today.bags} 袋 · {formatCnyMinor(snapshot.today.salesMinor)}</p>}
        <p className="text-xs text-text-secondary">标签打印机未连接，可手写标签或使用系统打印。</p>
        {prepared.ok && !blocked && attempt?.phase !== "settled" && <details>
          <summary className="cursor-pointer">标签预览</summary>
          <div className="counter-print-label my-2 border border-border p-3">
            <strong>{prepared.quote.productName}</strong>
            <p>净含量 {prepared.quote.netWeightGrams} g · 批次 {prepared.lot.lotCode}</p>
          </div>
          <button type="button" className="tablet-button" onClick={() => window.print()}>系统打印单张标签</button>
        </details>}
        {session.phase === "loading" && <p role="status">正在核对工作室与结算权限…</p>}
        {canOperate && displayPrice !== null && weight && !weight.ok ? <TabletAlert tone="warning" title="重量" body={weight.reason} /> : null}
        {mapError ? <TabletAlert tone="info" title="规格绑定" body={mapError} /> : null}
        {session.phase === "ready" && !session.canUse("counter") ? (
          <TabletAlert tone="info" title="套餐权限" body="当前工作室暂未开通门店结算，历史订单仍可查看。" />
        ) : null}
        {!session.online ? <TabletAlert tone="warning" title="网络断开" body="现在不能结算，也不会显示支付成功。" /> : null}
        <label className="flex flex-col gap-1 text-sm">
          顾客
          <select className="border border-border bg-background px-3" value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
            <option value="">选择顾客</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </label>
        {customers.find((item) => item.id === customerId)?.isDemo ? <DemoBadge /> : null}
        <p>
          收款：{COUNTER_PAYMENT_LABEL}
        </p>
        {error ? <TabletAlert tone="danger" title="结算没有完成" body={error} /> : null}
        {blocked ? <TabletAlert tone="warning" title="不能再开一单" body={blocked} /> : null}
        {attempt?.phase === "unconfirmed" ? (
          <TabletButton busy={busy} disabled={!canOperate} onClick={() => void lookupAttempt()}>查询这一单是否已建立</TabletButton>
        ) : null}
        {allowSameKeyRetry ? (
          <TabletButton
            busy={busy}
            disabled={!canOperate}
            onClick={() => { if (attempt) void submitDraft(attempt); }}
          >
            用原请求重试建单
          </TabletButton>
        ) : null}
        {receipt ? <TabletAlert tone="info" title="出库已记录" body={receipt} /> : null}
        {contextReady && session.canUse("counter") && !prepared.ok && !blocked ? <p className="text-sm text-text-secondary">{prepared.reason}</p> : null}
        <TabletButton
          tone="primary"
          busy={busy}
          disabled={!canOperate || Boolean(blocked) || !prepared.ok || attempt?.phase === "settled"}
          onClick={() => void settle()}
        >
          结算并出库
        </TabletButton>
        {attempt?.phase === "open" && attempt.orderId ? (
          <button
            type="button"
            className="border border-border"
            disabled={busy || !canOperate}
            onClick={() => {
              if (inFlight.current || !canOperate) return;
              inFlight.current = true;
              setBusy(true);
              setError(null);
              void continueOpen(attempt)
                .catch(() => setError("履约结果待核对，请继续这一单。"))
                .finally(() => {
                  inFlight.current = false;
                  setBusy(false);
                });
            }}
          >
            继续这一单
          </button>
        ) : null}
        {attempt?.phase === "settled" ? (
          <button type="button" className="border border-border" disabled={refreshing} onClick={() => {
            if (remember(null)) {
              setReading("");
              setSource(null);
              setStable(false);
              setReceipt(null);
              setQuantity(1);
              setSelectedLot("");
            }
          }}>下一单</button>
        ) : null}
        <Link href="/tablet/orders" className="inline-flex min-h-11 items-center">核对现场订单</Link>
      </section>
    </div>
  );
}
