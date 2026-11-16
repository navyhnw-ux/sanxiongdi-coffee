"use client";

import { useState } from "react";
import { Download } from "lucide-react";

export function ReconciliationExportButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onExport() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/reconciliation/finished?format=csv");
      if (!res.ok) {
        setError("导出失败，请稍后重试");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "finished-reconciliation.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("网络异常，无法导出");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-stretch gap-1 sm:items-end">
      <button
        type="button"
        onClick={onExport}
        disabled={busy}
        className="inline-flex min-h-11 items-center justify-center gap-2 border border-border bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
      >
        <Download className="size-4" aria-hidden />
        {busy ? "导出中…" : "导出 CSV"}
      </button>
      {error ? (
        <p className="text-sm text-status-hold" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
