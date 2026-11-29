import { StatusChip } from "@/components/ui/status-chip";
import { ROLE_LABEL, type StudioRole } from "@/lib/studio-roles";

export function TabletStatusLine({
  online,
  lastSuccessAt,
  lastDataAt,
  stale,
}: {
  online: boolean;
  lastSuccessAt: string | null;
  lastDataAt: string | null;
  stale: boolean;
}) {
  return (
    <dl className="grid gap-[var(--tablet-gap)] sm:grid-cols-2">
      <div className="border border-border bg-bg-elevated px-3 py-3">
        <dt className="text-xs text-text-tertiary">连接</dt>
        <dd className="mt-1">
          <StatusChip
            label={online ? "在线" : "网络断开"}
            tone={online ? "pass" : "hold"}
          />
        </dd>
      </div>
      <div className="border border-border bg-bg-elevated px-3 py-3">
        <dt className="text-xs text-text-tertiary">刷新</dt>
        <dd className="mt-1 text-sm text-text-secondary">定时刷新，不是实时曲线</dd>
      </div>
      <div className="border border-border bg-bg-elevated px-3 py-3">
        <dt className="text-xs text-text-tertiary">最后成功请求</dt>
        <dd className="mt-1 text-sm tabular-nums">{formatTabletTime(lastSuccessAt)}</dd>
      </div>
      <div className="border border-border bg-bg-elevated px-3 py-3">
        <dt className="text-xs text-text-tertiary">最后数据更新</dt>
        <dd className="mt-1 text-sm tabular-nums">
          {formatTabletTime(lastDataAt)}
          {stale ? <span className="ml-2 text-status-hold">已过期</span> : null}
        </dd>
      </div>
    </dl>
  );
}

export function formatTabletTime(value: string | null) {
  if (!value) return "尚无";
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return "无法解析";
  return new Date(ms).toLocaleString("zh-CN", { hour12: false });
}

export function TabletRole({ role }: { role: StudioRole | null }) {
  if (!role) return <span className="text-text-tertiary">角色未知</span>;
  return <span>{ROLE_LABEL[role]}</span>;
}

export function TabletNotice({
  title,
  body,
  tone = "neutral",
}: {
  title: string;
  body: string;
  tone?: "neutral" | "warn" | "danger";
}) {
  const toneClass =
    tone === "danger"
      ? "border-status-hold text-status-hold"
      : tone === "warn"
        ? "border-accent-orange text-text-secondary"
        : "border-border text-text-secondary";
  return (
    <section className={`border bg-bg-elevated px-4 py-5 ${toneClass}`}>
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      <p className="mt-2 text-sm leading-6">{body}</p>
    </section>
  );
}
