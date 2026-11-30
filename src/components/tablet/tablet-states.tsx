import type { ReactNode } from "react";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { SkeletonBlock } from "@/components/ui/skeleton-block";
import { StatusChip } from "@/components/ui/status-chip";
import { ROLE_LABEL, type StudioRole } from "@/lib/studio-roles";

export function formatTabletTime(value: string | null) {
  if (!value) return "尚无";
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return "无法解析";
  return new Date(ms).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
  });
}

export function TabletRole({ role }: { role: StudioRole | null }) {
  if (!role) return <span className="text-text-tertiary">未知</span>;
  return <span>{ROLE_LABEL[role]}</span>;
}

export function TabletStatusBoard({
  workspace,
  identity,
  role,
  connection,
  connectionTone,
  lastSuccessAt,
  lastDataAt,
  stale,
}: {
  workspace: string;
  identity: string;
  role: string;
  connection: string;
  connectionTone: "pass" | "hold" | "warn" | "neutral";
  lastSuccessAt: string | null;
  lastDataAt: string | null;
  stale: boolean;
}) {
  const cells: Array<{ label: string; value: ReactNode }> = [
    { label: "工作室", value: workspace },
    { label: "身份", value: identity },
    { label: "角色", value: role },
    {
      label: "连接",
      value: <StatusChip label={connection} tone={connectionTone} />,
    },
    {
      label: "最后成功请求",
      value: <span className="font-num tabular-nums">{formatTabletTime(lastSuccessAt)}</span>,
    },
    {
      label: "最新批次记录变更",
      value: (
        <span className="font-num tabular-nums">
          {formatTabletTime(lastDataAt)}
          {stale ? <span className="ml-2 text-status-hold">已过期</span> : null}
        </span>
      ),
    },
  ];
  return (
    <dl className="grid grid-cols-2 border border-border bg-bg-elevated lg:grid-cols-3">
      {cells.map((cell) => (
        <div
          key={cell.label}
          className="flex min-h-11 flex-col justify-center border-b border-r border-border px-3 py-2"
        >
          <dt className="text-xs text-text-tertiary">{cell.label}</dt>
          <dd className="mt-0.5 text-sm text-foreground">{cell.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TabletSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="正在加载">
      <SkeletonBlock className="h-11 w-full" />
      <SkeletonBlock className="h-11 w-full" />
      <SkeletonBlock className="h-11 w-2/3" />
    </div>
  );
}

export function TabletAlert({
  tone,
  title,
  body,
}: {
  tone: "danger" | "warning" | "info";
  title: string;
  body: string;
}) {
  return (
    <FormAlert tone={tone} title={title}>
      {body}
    </FormAlert>
  );
}

export function TabletEmpty({ title, description }: { title: string; description: string }) {
  return <EmptyState title={title} description={description} />;
}

export function TabletSampleMark() {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
      <DemoBadge />
      <span>界面样本，不是云端炉温。</span>
    </p>
  );
}
