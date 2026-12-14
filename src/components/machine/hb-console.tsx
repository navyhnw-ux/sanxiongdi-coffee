"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { MetricValue } from "@/components/ui/metric";
import { NativeSelect } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/ui/status-badge";
import { CurveChart } from "@/components/curve/curve-chart";
import { DEMO_LABEL } from "@/data/demo";
import {
  HB_SERIAL_PROFILES,
  hbReadingToSample,
  type HbVariant,
} from "@/domain/hb-tc4";
import {
  createHbSimulator,
  simulatorBootstrapUnits,
  simulatorCharge,
  simulatorPollReading,
  type HbSimulatorState,
} from "@/domain/hb-tc4-simulator";
import { calculateRoR, DEFAULT_ROR_CONFIG } from "@/domain/ror";
import type { RoastEvent, RoastSample } from "@/domain/types";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import {
  CONNECTION_STATE_LABEL,
  HB_VARIANT_LABEL,
} from "@/lib/machine-labels";
import {
  HbSerialSession,
  isWebSerialSupported,
  openHbPort,
  requestHbSerialPort,
} from "@/lib/hb-web-serial";

type BatchOption = { id: string; batchCode: string };

type ConnKind =
  | "disconnected"
  | "unsupported"
  | "connecting"
  | "connected"
  | "simulator"
  | "error"
  | "protocol_unconfirmed";

function formatMmSs(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function subscribeWebSerial() {
  return () => {};
}

/** 服务端 / 水合阶段假定「支持」，避免 Node 的 navigator 无 serial 与浏览器不一致 */
function getWebSerialServerSnapshot() {
  return true;
}

export function HbConsole({ batches }: { batches: BatchOption[] }) {
  const [variant, setVariant] = useState<HbVariant>("model_s");
  const webSerialOk = useSyncExternalStore(
    subscribeWebSerial,
    isWebSerialSupported,
    getWebSerialServerSnapshot,
  );
  const [conn, setConn] = useState<ConnKind>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [batchId, setBatchId] = useState(batches[0]?.id ?? "");
  const [recording, setRecording] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [latestBt, setLatestBt] = useState<number | null>(null);
  const [latestEt, setLatestEt] = useState<number | null>(null);
  const [latestIt, setLatestIt] = useState<number | null>(null);
  const [samples, setSamples] = useState<RoastSample[]>([]);
  const [events, setEvents] = useState<RoastEvent[]>([]);

  const sessionRef = useRef<HbSerialSession | null>(null);
  const simRef = useRef<HbSimulatorState | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number | null>(null);
  const sourceRowRef = useRef(0);
  /* 事件/轮询回调内取墙钟；非 render 路径 */
  const clockMs = useCallback(() => Date.now(), []);

  const rorPoints = useMemo(() => {
    const r = calculateRoR(samples, DEFAULT_ROR_CONFIG);
    return r.ok ? r.value : [];
  }, [samples]);

  const latestRor = useMemo(() => {
    const last = [...rorPoints].reverse().find((p) => p.valueCPerMin != null);
    return last?.valueCPerMin ?? null;
  }, [rorPoints]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const pushSample = useCallback(
    (sample: RoastSample, rawLine?: string) => {
      setSamples((prev) => {
        const next = [...prev, sample];
        return next;
      });
      setLatestBt(sample.btC);
      setLatestEt(sample.etC);
      if (recording && runId && batchId) {
        void fetch(`/api/roast-batches/${batchId}/curve/live/${runId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            samples: [sample],
            rawLines: rawLine ? [rawLine] : undefined,
          }),
        });
      }
    },
    [recording, runId, batchId],
  );

  const pollOnce = useCallback(async () => {
    try {
      if (simRef.current) {
        const polled = simulatorPollReading(simRef.current);
        if (!polled.ok) {
          setError(polled.error.message);
          return;
        }
        simRef.current = polled.value.state;
        const t =
          recordStartRef.current == null
            ? polled.value.state.elapsedSeconds
            : (clockMs() - recordStartRef.current) / 1000;
        setElapsed(t);
        sourceRowRef.current += 1;
        const sample = hbReadingToSample(
          polled.value.reading,
          t,
          sourceRowRef.current,
        );
        setLatestIt(polled.value.reading.itC);
        pushSample(sample, polled.value.reading.rawLine);
        return;
      }
      if (sessionRef.current) {
        const reading = await sessionRef.current.readOnce();
        const t =
          recordStartRef.current == null
            ? elapsed + HB_SERIAL_PROFILES[variant].pollIntervalMs / 1000
            : (clockMs() - recordStartRef.current) / 1000;
        setElapsed(t);
        sourceRowRef.current += 1;
        setLatestIt(reading.itC);
        pushSample(hbReadingToSample(reading, t, sourceRowRef.current), reading.rawLine);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取失败");
    }
  }, [clockMs, elapsed, pushSample, variant]);

  const startPolling = useCallback(() => {
    stopPolling();
    const ms = HB_SERIAL_PROFILES[variant].pollIntervalMs;
    void pollOnce();
    pollRef.current = setInterval(() => {
      void pollOnce();
    }, ms);
  }, [pollOnce, stopPolling, variant]);

  async function connectSimulator() {
    setError(null);
    setBusy(true);
    try {
      await sessionRef.current?.close();
      sessionRef.current = null;
      let state = createHbSimulator(variant);
      const boot = simulatorBootstrapUnits(state, "C");
      if (!boot.ok) throw new Error(boot.error.message);
      state = boot.value;
      simRef.current = state;
      setSamples([]);
      setEvents([]);
      setElapsed(0);
      sourceRowRef.current = 0;
      setConn("simulator");
      startPolling();
    } catch (e) {
      setConn("error");
      setError(e instanceof Error ? e.message : "模拟器启动失败");
    } finally {
      setBusy(false);
    }
  }

  async function connectSerial() {
    setError(null);
    if (!webSerialOk) {
      setConn("unsupported");
      setError(
        "当前环境不支持 Web Serial API。请在本机使用 Chrome/Edge 连接烘豆机。",
      );
      return;
    }
    setBusy(true);
    setConn("connecting");
    try {
      simRef.current = null;
      const port = await requestHbSerialPort();
      await openHbPort(port, variant);
      const session = new HbSerialSession(port);
      await session.start();
      await session.sendUnitsC();
      sessionRef.current = session;
      setSamples([]);
      setEvents([]);
      setElapsed(0);
      sourceRowRef.current = 0;
      setConn(
        variant === "standard" ? "protocol_unconfirmed" : "connected",
      );
      startPolling();
    } catch (e) {
      setConn("error");
      setError(
        e instanceof Error
          ? e.message
          : "串口连接失败：请检查驱动（Model S=CH34x，Standard=CP210x）与线缆",
      );
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    stopPolling();
    await sessionRef.current?.close();
    sessionRef.current = null;
    simRef.current = null;
    setConn(webSerialOk ? "disconnected" : "unsupported");
    setRecording(false);
    setRunId(null);
    recordStartRef.current = null;
  }

  async function startRecording() {
    if (!batchId) {
      setError("请先选择要写入的烘焙批次");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const source =
        conn === "simulator" ? "hb-tc4-simulator" : "hb-tc4-live";
      const res = await fetch(
        `/api/roast-batches/${batchId}/curve/live/start`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source,
            variant,
            isDemo: conn === "simulator",
          }),
        },
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      setRunId(json.value.run.id);
      setRecording(true);
      recordStartRef.current = clockMs();
      setSamples([]);
      setEvents([]);
      sourceRowRef.current = 0;
      if (simRef.current) {
        simRef.current = simulatorCharge(simRef.current);
      }
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  async function stopRecording() {
    if (!runId || !batchId) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/roast-batches/${batchId}/curve/live/${runId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ samples: [], events, finalize: true }),
        },
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      setRecording(false);
      recordStartRef.current = null;
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  function markEvent(type: RoastEvent["type"]) {
    const ev: RoastEvent = {
      type,
      tSeconds: elapsed,
      temperatureC: latestBt,
      source: "manual",
    };
    setEvents((prev) => [...prev.filter((e) => e.type !== type), ev]);
    if (type === "charge" && simRef.current) {
      simRef.current = simulatorCharge(simRef.current);
      recordStartRef.current = clockMs();
      setElapsed(0);
    }
    if (recording && runId && batchId) {
      void fetch(`/api/roast-batches/${batchId}/curve/live/${runId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ samples: [], events: [ev] }),
      });
    }
  }

  useEffect(() => () => stopPolling(), [stopPolling]);

  const displayConn: ConnKind =
    conn === "disconnected" && !webSerialOk ? "unsupported" : conn;

  const connLabel =
    CONNECTION_STATE_LABEL[displayConn] ??
    CONNECTION_STATE_LABEL.disconnected;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3 border-t border-border pt-5">
        <h2 className="text-sm font-medium">HB 连机（只读）</h2>
        <p className="text-xs text-muted-foreground">
          禁止发送 OT1/OT2/IO3/DCFAN/PID 等控制指令。RoR 由 BT 样本用现有引擎计算。
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="机型档位">
            <NativeSelect
              className="min-h-11"
              value={variant}
              disabled={conn === "connected" || conn === "simulator" || busy}
              onChange={(e) => setVariant(e.target.value as HbVariant)}
            >
              <option value="model_s">{HB_VARIANT_LABEL.model_s}</option>
              <option value="standard">{HB_VARIANT_LABEL.standard}</option>
            </NativeSelect>
          </Field>
          <Field label="写入烘焙批次">
            <NativeSelect
              className="min-h-11"
              value={batchId}
              disabled={recording}
              onChange={(e) => setBatchId(e.target.value)}
            >
              {batches.length === 0 ? (
                <option value="">暂无批次</option>
              ) : (
                batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchCode}
                  </option>
                ))
              )}
            </NativeSelect>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            label={connLabel}
            tone={
              displayConn === "connected" || displayConn === "simulator"
                ? "ok"
                : displayConn === "protocol_unconfirmed" ||
                    displayConn === "connecting"
                  ? "warning"
                  : displayConn === "error" || displayConn === "unsupported"
                    ? "danger"
                    : "neutral"
            }
          />
          {displayConn === "simulator" ? (
            <Badge
              variant="outline"
              className="border-warning/40 bg-warning/15 text-warning-foreground"
            >
              {DEMO_LABEL}
            </Badge>
          ) : null}
          {variant === "standard" ? (
            <StatusBadge label="协议待真机确认" tone="warning" />
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {process.env.NODE_ENV === "development" ? (
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            onClick={() => void connectSimulator()}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            连接模拟器
          </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy || !webSerialOk}
            onClick={() => void connectSerial()}
          >
            请求串口（Web Serial）
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy || conn === "disconnected" || conn === "unsupported"}
            onClick={() => void disconnect()}
          >
            断开
          </Button>
        </div>
        {!webSerialOk ? (
          <FormAlert tone="warning" title="无 Web Serial">
            当前浏览器不支持串口直连。请选择支持串口的
            Chromium 桌面浏览器打开本页。
          </FormAlert>
        ) : null}
      </section>

      {error ? (
        <FormAlert tone="danger" title="机边读取">
          {error}
        </FormAlert>
      ) : null}

      <section className="flex flex-col gap-4 border-t border-border pt-5">
        <h2 className="text-sm font-medium">机边控制台</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="border-b border-border pb-2">
            <p className="text-xs text-muted-foreground">豆温 BT</p>
            <MetricValue size="lg">
              {latestBt == null ? "—" : latestBt.toFixed(1)}
            </MetricValue>
            <span className="text-xs text-muted-foreground"> °C</span>
          </div>
          <div className="border-b border-border pb-2">
            <p className="text-xs text-muted-foreground">排风 ET</p>
            <MetricValue size="lg">
              {latestEt == null ? "—" : latestEt.toFixed(1)}
            </MetricValue>
            <span className="text-xs text-muted-foreground"> °C</span>
          </div>
          <div className="border-b border-border pb-2">
            <p className="text-xs text-muted-foreground">进风 IT</p>
            <MetricValue size="lg">
              {latestIt == null ? "—" : latestIt.toFixed(1)}
            </MetricValue>
            <span className="text-xs text-muted-foreground"> °C</span>
          </div>
          <div className="border-b border-border pb-2">
            <p className="text-xs text-muted-foreground">RoR</p>
            <MetricValue size="lg">
              {latestRor == null ? "—" : latestRor.toFixed(1)}
            </MetricValue>
            <span className="text-xs text-muted-foreground"> °C/min</span>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          计时{" "}
          <MetricValue size="sm">{formatMmSs(elapsed)}</MetricValue>
          {recording ? " · 录制中" : ""}
        </p>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(
            [
              ["charge", "入豆"],
              ["yellow", "转黄"],
              ["fcs", "一爆"],
              ["drop", "下豆"],
            ] as const
          ).map(([type, label]) => (
            <Button
              key={type}
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={conn === "disconnected" || conn === "unsupported"}
              onClick={() => markEvent(type)}
            >
              {label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11"
            disabled={
              busy ||
              recording ||
              conn === "disconnected" ||
              conn === "unsupported" ||
              !batchId
            }
            onClick={() => void startRecording()}
          >
            开始记录
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy || !recording}
            onClick={() => void stopRecording()}
          >
            停止记录
          </Button>
        </div>

        {samples.length >= 2 ? (
          <CurveChart
            samples={samples}
            rorPoints={rorPoints}
            events={events}
            compact
          />
        ) : (
          <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
            连接后将显示实时曲线（图例外置、仅客户端渲染）。
          </p>
        )}
      </section>
    </div>
  );
}
