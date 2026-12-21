"use client";

import { useEffect, useState } from "react";
import { BridgeHistory } from "./bridge-history";
import { BridgeCurve, type Batch } from "./bridge-curve";
import { StatusBadge } from "@/components/ui/status-badge";

type Device = {
  device_id: string; machine_name: string; brand: string; online: boolean;
  readings: Record<string, number> | null; batches: Batch[];
};

export function BridgeOverview({ studio, initial }: { studio: string; initial: Device[] | null }) {
  const [snapshot, setSnapshot] = useState<{ source: Device[] | null; data: Device[] | null }>();
  const devices = snapshot && snapshot.source === initial ? snapshot.data : initial;
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        if (document.hidden) return;
        const response = await fetch("/api/machines/overview", {
          cache: "no-store", headers: { "x-expected-studio-id": studio },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        });
        if (!response.ok) throw new Error();
        const { value } = await response.json();
        if (!controller.signal.aborted) setSnapshot({ source: initial, data: value });
      } catch {
        if (!controller.signal.aborted) setSnapshot({ source: initial, data: null });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 15000);
      }
    }
    timer = setTimeout(refresh, 15000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [studio, initial]);
  if (!devices) return <p role="status">设备状态暂不可用，正在重试。</p>;
  if (!devices.length) return <p className="text-sm text-text-secondary">当前工作室还没有登记采集桥接器。</p>;
  return <ul className="divide-y divide-border rounded-md border border-border bg-bg-elevated">
    {devices.map(d => <li key={d.device_id} className="grid min-w-0 gap-3 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><strong>{d.machine_name}</strong> · {d.brand} <StatusBadge label={d.online ? "在线" : "离线"} tone={d.online ? "ok" : "neutral"} /></div>
        <p className="tabular-nums">{!d.online && "末次采样 · "}BT {d.readings?.BT ?? "—"} °C · ET {d.readings?.ET ?? "—"} °C · RoR {d.readings?.RoR ?? "—"} °C/min</p>
        <BridgeHistory device={d.device_id} studio={studio} />
      </div>
      {d.batches.length > 0 ? <BridgeCurve key={d.batches[0].id} device={d.device_id} batches={d.batches} studio={studio} /> :
        <p className="text-text-secondary">等待首个批次的采样。</p>}
    </li>)}
  </ul>;
}
