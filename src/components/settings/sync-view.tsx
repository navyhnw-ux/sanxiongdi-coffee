"use client";

import { useCallback, useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Num } from "@/components/ui/number";
import { StatusChip } from "@/components/ui/status-chip";
import { Toolbar } from "@/components/ui/toolbar";
import { demoSyncState } from "@/data/studio-demo";
import { formatTimeZh } from "@/lib/format";
import { cn } from "@/lib/utils";

type SyncState = {
  mode: "local" | "cloud";
  projectUrl: string | null;
  userEmail: string | null;
  studioName: string | null;
  lastPullAt: string | null;
  lastPushAt: string | null;
  pendingChanges: number;
  online: boolean;
  devices: Array<{ id: string; label: string; lastSeenAt: string }>;
  conflicts: Array<{ id: string; reason: string }>;
  reason: string | null;
};

export function SyncView() {
  const [state, setState] = useState<SyncState>({
    ...demoSyncState,
    reason: null,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/studio/sync");
      const json = await res.json();
      if (!json.ok) {
        setError(json.error?.message ?? "无法读取同步状态");
        return;
      }
      setState(json.value);
      setError(null);
    } catch {
      setError("无网络");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (state.mode !== "cloud") return;
    const id = window.setInterval(() => {
      void load();
    }, 30000);
    return () => window.clearInterval(id);
  }, [state.mode, load]);

  async function syncNow() {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/studio/sync", { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error?.message ?? "同步失败");
        return;
      }
      setMessage(json.value.message);
      await load();
    } catch {
      setError("无网络");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 md:px-6">
      <Toolbar title="数据同步" description="电脑与手机共用同一工作室台账">
        {state?.mode === "local" ? <DemoBadge /> : null}
        <button
          type="button"
          disabled={busy}
          className={cn(
            buttonVariants({ size: "lg" }),
            "min-h-11 rounded-md bg-primary text-text-on-primary hover:bg-primary-hover",
          )}
          onClick={() => void syncNow()}
        >
          {busy ? "同步中…" : "立即同步"}
        </button>
      </Toolbar>

      {error ? (
        <p className="rounded-md bg-status-hold-bg px-3 py-2 text-sm text-status-hold" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-md bg-status-pass-bg px-3 py-2 text-sm text-status-pass" role="status">
          {message}
        </p>
      ) : null}

      <dl className="grid gap-3 border border-border bg-bg-elevated p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-text-tertiary">连接</dt>
          <dd className="mt-1 flex items-center gap-2">
            <StatusChip
              label={state.mode === "cloud" ? "已连接云端" : "未连接云端"}
              tone={state.mode === "cloud" ? "pass" : "neutral"}
            />
            <StatusChip
              label={state.online ? "在线" : "离线"}
              tone={state.online ? "pass" : "warn"}
            />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-tertiary">账号</dt>
          <dd className="mt-1 text-foreground">
            {state.userEmail ?? "未登录（离线预览）"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-tertiary">工作室</dt>
          <dd className="mt-1 text-foreground">{state.studioName ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-tertiary">待推送变更</dt>
          <dd className="mt-1">
            <Num size="xl" className="text-foreground">
              {state.pendingChanges}
            </Num>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-tertiary">上次拉取</dt>
          <dd className="mt-1 font-num text-text-secondary">
            {state.lastPullAt ? formatTimeZh(state.lastPullAt) : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-tertiary">上次推送</dt>
          <dd className="mt-1 font-num text-text-secondary">
            {state.lastPushAt ? formatTimeZh(state.lastPushAt) : "—"}
          </dd>
        </div>
        {state.projectUrl ? (
          <div className="sm:col-span-2">
            <dt className="text-xs text-text-tertiary">项目</dt>
            <dd className="mt-1 break-all font-mono-id text-xs text-text-secondary">
              {state.projectUrl}
            </dd>
          </div>
        ) : null}
        {state.reason ? (
          <div className="sm:col-span-2">
            <dt className="text-xs text-text-tertiary">说明</dt>
            <dd className="mt-1 text-status-warn">{state.reason}</dd>
          </div>
        ) : null}
      </dl>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-foreground">设备</h2>
        <ul className="divide-y divide-border border border-border">
          {state.devices.map((d) => (
            <li
              key={d.id}
              className="flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-sm"
            >
              <span className="text-foreground">{d.label}</span>
              <span className="font-num text-xs text-text-tertiary">
                {formatTimeZh(d.lastSeenAt)}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-text-tertiary">
          机边串口仍在插着烘豆机的电脑上；手机通过同步实时查看同一批次。
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-foreground">冲突</h2>
        {state.conflicts.length === 0 ? (
          <EmptyState title="无冲突" description="最近同步无未解决冲突。" />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {state.conflicts.map((c) => (
              <li key={c.id} className="px-3 py-3 text-sm text-status-hold">
                {c.reason}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
