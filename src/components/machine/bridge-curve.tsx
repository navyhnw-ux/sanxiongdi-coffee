"use client";

import { useEffect, useRef, useState } from "react";

type Sample = { captured_at: string; readings: Record<string, number> };

export function BridgeCurve({ device, batch, studio }: { device: string; batch: string; studio: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ device, batch });
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const response = await fetch(`/api/machines/curve?${query}`, { signal: controller.signal, headers: { "x-expected-studio-id": studio } });
        if (!response.ok) throw new Error("曲线不可用");
        const data = await response.json() as { ok: boolean; value: Sample[] };
        if (!data.ok) throw new Error("曲线不可用");
        setSamples(data.value.toReversed());
        setUnavailable(false);
      } catch {
        if (!controller.signal.aborted) {
          setSamples([]);
          setUnavailable(true);
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [device, batch, studio]);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const { width, height } = element;
    context.clearRect(0, 0, width, height);
    const temperatures = samples.flatMap(({ readings }) => [readings.BT, readings.ET])
      .filter(Number.isFinite);
    if (!temperatures.length) return;
    const bottom = Math.min(...temperatures);
    const temperatureRange = Math.max(1, Math.max(...temperatures) - bottom);
    const first = Date.parse(samples[0].captured_at);
    const timeRange = Math.max(1, Date.parse(samples[samples.length - 1].captured_at) - first);
    for (const [field, color] of [["BT", "#235c45"], ["ET", "#996433"]]) {
      let connected = false;
      context.beginPath();
      context.lineWidth = 2;
      context.strokeStyle = color;
      for (const { captured_at, readings } of samples) {
        if (!Number.isFinite(readings[field])) {
          connected = false;
          continue;
        }
        const x = 8 + (Date.parse(captured_at) - first) / timeRange * (width - 16);
        const y = height - 8 - (readings[field] - bottom) / temperatureRange * (height - 16);
        if (connected) context.lineTo(x, y);
        else context.moveTo(x, y);
        connected = true;
      }
      context.stroke();
    }
  }, [samples]);

  return (
    <div className="space-y-1">
      <p className="text-xs text-text-secondary" role="status">
        {unavailable ? "曲线暂不可用" : `BT 豆温（绿） · ET 排风（棕） · 最近 ${samples.length} 点`}
      </p>
      <canvas ref={canvas} width={720} height={140} className="w-full border border-border"
        aria-label="当前批次 BT 和 ET 采样曲线" role="img" />
    </div>
  );
}
