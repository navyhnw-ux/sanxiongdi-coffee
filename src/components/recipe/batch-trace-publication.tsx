"use client";

import { useEffect, useState } from "react";

type Publication = { publishedAt: string | null; code?: string; storefront?: string; lotCode?: string; productName?: string };

async function call(path: string, method: "GET" | "POST" | "DELETE", signal?: AbortSignal) {
  const response = await fetch(path, {
    method, signal,
    ...(method === "POST" ? {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviewed: true }),
    } : {}),
  });
  const payload = await response.json() as {
    ok: boolean; value?: Publication; error?: { message?: string };
  };
  if (!response.ok || !payload.ok) throw new Error(payload.error?.message ?? "追溯档案操作失败");
  return payload.value;
}

export function BatchTracePublication({ lotId }: { lotId: string }) {
  const path = `/api/studio/mp-trace/${encodeURIComponent(lotId)}`;
  const [record, setRecord] = useState<Publication>();
  const [reviewed, setReviewed] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void call(path, "GET", controller.signal)
      .then((value) => { if (!controller.signal.aborted) setRecord(value); })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "读取公开档案失败");
      });
    return () => controller.abort();
  }, [path]);

  async function saveLabel(code: string, print = false) {
    const preview = print ? window.open("", "_blank") : null;
    if (print && !preview) {
      setError("打印窗口未能打开。请下载标签后打印。");
      return;
    }
    if (preview) preview.opener = null;
    try {
      const { makeTraceLabel } = await import("@/lib/trace-label");
      const svg = makeTraceLabel({ code, storefront: record?.storefront, batch: record?.lotCode ?? "见包装", product: record?.productName });
      const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      if (preview) {
        const doc = preview.document;
        doc.title = "三兄弟咖啡 · 追溯标签";
        const style = doc.createElement("style");
        style.textContent = "@page { size: 60mm 40mm; margin: 0 } body { margin: 0 } img { display: block; width: 60mm; height: 40mm }";
        doc.head.append(style);
        const image = doc.createElement("img");
        image.alt = "批次追溯标签";
        image.addEventListener("load", () => {
          preview.focus();
          preview.print();
        }, { once: true });
        image.src = url;
        doc.body.replaceChildren(image);
        preview.addEventListener("pagehide", () => URL.revokeObjectURL(url), { once: true });
        return;
      }
      const link = document.createElement("a");
      link.href = url;
      link.download = "coffee-trace-label.svg";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      preview?.close();
      setError("无法生成标签，请保存追溯码后重试");
    }
  }

  async function change(method: "POST" | "DELETE") {
    setWorking(true);
    setError("");
    try {
      const value = await call(path, method);
      setRecord(method === "DELETE" ? { publishedAt: null } : value);
      setReviewed(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作结果未确认，请刷新页面核对");
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded border border-border p-4" aria-label="消费者追溯">
      <h2 className="font-medium">消费者追溯</h2>
      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
      {record?.publishedAt ? (
        <>
          <p className="text-sm">已签发公开码。小程序可手动输入追溯码。</p>
          {record.code ? (
            <div className="flex flex-col gap-2">
              <p className="break-all font-mono text-sm">请保存本次签发的追溯码 {record.code}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="min-h-11 rounded border border-border px-4"
                  onClick={() => { if (record.code) void saveLabel(record.code); }}>下载 60 × 40 mm 标签</button>
                <button type="button" className="min-h-11 rounded border border-border px-4"
                  onClick={() => { if (record.code) void saveLabel(record.code, true); }}>打印标签</button>
              </div>
              <p className="text-sm text-text-secondary">保存标签后可再次打印同一个码。打印时按实际尺寸输出。</p>
            </div>
          ) : <p className="text-sm text-text-secondary">已签发的原码仅在签发时显示。</p>}
          <button type="button" className="min-h-11 self-start rounded border border-border px-4"
            disabled={working} onClick={() => void change("DELETE")}>撤销公开码</button>
        </>
      ) : record ? (
        <>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />
            已核对本批次，允许公开商品名称、批次编号与包装时间
          </label>
          <button type="button" className="min-h-11 self-start rounded bg-primary px-4 text-primary-foreground"
            disabled={!reviewed || working} onClick={() => void change("POST")}>发布并签发追溯码</button>
        </>
      ) : !error ? <p className="text-sm text-text-secondary">正在读取发布状态…</p> : null}
    </section>
  );
}
