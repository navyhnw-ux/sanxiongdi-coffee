"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TabletAlert, TabletEmpty } from "@/components/tablet/tablet-states";
import { TabletButton } from "@/components/tablet/ui/tablet-controls";
import { classifyScan, pushScannerKey, tracePrintJob } from "@/lib/tablet-peripherals";
import { publicQrPayload, publicQrSvg } from "@/lib/tablet-qr";

type PublicEvent = { stage?: string; title?: string; occurredAt?: string };
type PublicTrace = { productName: string; lotCode: string; events: PublicEvent[] };

export default function TabletScanPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [buffer, setBuffer] = useState("");
  const [lastKeyAt, setLastKeyAt] = useState(0);
  const [trace, setTrace] = useState<PublicTrace | null>(null);
  const [message, setMessage] = useState("扫码或输入追溯短码。购买页在小程序，这里不生成。");
  const [busy, setBusy] = useState(false);
  const [qrKind, setQrKind] = useState<"trace" | "product" | "order">("trace");
  const [qrInput, setQrInput] = useState("");
  const preview = publicQrPayload(qrKind, qrInput);

  async function lookup(raw: string) {
    const event = classifyScan(raw);
    if (event.kind === "sku") {
      router.push(`/tablet/counter?sku=${encodeURIComponent(event.code)}`);
      return;
    }
    if (event.kind !== "trace") {
      setTrace(null);
      setMessage("这不是追溯短码。暂无记录。");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/mp/v1/trace/${encodeURIComponent(event.code)}`, { cache: "no-store" });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; value?: PublicTrace } | null;
      if (!response.ok || !body?.ok || !body.value) {
        setTrace(null);
        setMessage("暂无记录");
        return;
      }
      setTrace({
        productName: body.value.productName,
        lotCode: body.value.lotCode,
        events: Array.isArray(body.value.events) ? body.value.events : [],
      });
      setMessage(body.value.events?.length ? "已读到公开记录。" : "暂无记录");
    } catch {
      setTrace(null);
      setMessage("网络断开，没有读到追溯。这不是暂无记录。");
    } finally {
      setBusy(false);
    }
  }

  async function printLabel() {
    if (!trace) return;
    const job = tracePrintJob(code.trim());
    if (job.status !== "ready") {
      setMessage("暂无记录");
      return;
    }
    const preview = window.open("", "_blank");
    if (!preview) {
      setMessage("打印窗口没有打开。");
      return;
    }
    preview.opener = null;
    const { makeTraceLabel } = await import("@/lib/trace-label");
    const svg = makeTraceLabel({ code: job.code, batch: trace.lotCode, product: trace.productName });
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const doc = preview.document;
    doc.title = "追溯标签";
    const image = doc.createElement("img");
    image.alt = "批次追溯标签";
    image.src = url;
    image.addEventListener("load", () => preview.print(), { once: true });
    doc.body.replaceChildren(image);
  }

  return (
    <section className="tablet-counter-panel" aria-label="扫码溯源">
      <h1 className="text-lg font-medium">扫码</h1>
      <p>{message}</p>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void lookup(code);
        }}
      >
        <input
          className="min-h-11 flex-1 border border-border bg-background px-3"
          value={code}
          aria-label="追溯短码"
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => {
            const now = Date.now();
            const next = pushScannerKey(buffer, event.key, now - lastKeyAt);
            setBuffer(next.buffer);
            setLastKeyAt(now);
            if (next.emit) {
              setCode(next.emit);
              void lookup(next.emit);
            }
          }}
        />
        <TabletButton type="submit" tone="primary" busy={busy}>查询</TabletButton>
      </form>
      {trace ? (
        <div>
          <p>{trace.productName}</p>
          <p className="font-num tabular-nums">{trace.lotCode}</p>
          {trace.events.length === 0 ? (
            <TabletEmpty title="暂无记录" description="这个短码没有可公开的环节。" />
          ) : (
            <ol className="border border-border">
              {trace.events.map((item, index) => (
                <li key={`${item.stage ?? "event"}-${index}`} className="tablet-pay-line">
                  <span>{item.title || "暂无记录"}</span>
                  <span className="tabular-nums">{item.occurredAt || ""}</span>
                </li>
              ))}
            </ol>
          )}
          <TabletButton onClick={() => void printLabel()}>打印追溯标签</TabletButton>
        </div>
      ) : (
        <TabletAlert tone="info" title="顾客购买码" body="暂无记录。小程序落地页不在平板生成。" />
      )}
      {message.includes("网络断开") ? (
        <TabletButton onClick={() => void lookup(code)}>重新查询</TabletButton>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {(["trace", "product", "order"] as const).map((kind) => (
          <TabletButton key={kind} onClick={() => setQrKind(kind)}>
            {kind === "trace" ? "批次" : kind === "product" ? "商品" : "订单"}
          </TabletButton>
        ))}
      </div>
      <input
        className="min-h-11 border border-border bg-background px-3"
        aria-label="二维码短码"
        value={qrInput}
        onChange={(event) => setQrInput(event.target.value)}
      />
      {preview.ok ? (
        <div className="flex flex-col gap-2">
          <p className="break-all font-num text-sm tabular-nums">{preview.payload}</p>
          <div
            className="h-28 w-28"
            dangerouslySetInnerHTML={{ __html: publicQrSvg(preview.payload) }}
          />
          <p>预览只含短参数。未接标签机，不标打印通过。</p>
        </div>
      ) : (
        <p>暂无记录</p>
      )}
    </section>
  );
}
