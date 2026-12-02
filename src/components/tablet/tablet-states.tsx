import type { ReactNode } from "react";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { SkeletonBlock } from "@/components/ui/skeleton-block";
import { StatusChip } from "@/components/ui/status-chip";
import { ROLE_LABEL, type StudioRole } from "@/lib/studio-roles";
import { formatTabletTime } from "@/lib/tablet-follow";

export { formatTabletTime };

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
  return (
    <section className="tablet-statusbar" aria-label="当前工作状态">
      <div className="tablet-status-primary">
        <div className="tablet-status-workspace">
          <span className="tablet-eyebrow">当前工作室</span>
          <strong>{workspace}</strong>
        </div>
        <div className="tablet-status-connection">
          <StatusChip label={connection} tone={connectionTone} />
          {stale ? <span className="tablet-stale">数据已过期</span> : null}
        </div>
      </div>
      <div className="tablet-status-secondary">
        <span>{identity}</span>
        <span className="tablet-status-dot">·</span>
        <span>{role}</span>
        <span className="tablet-status-dot">·</span>
        <span>更新于 {formatTabletTime(lastSuccessAt)}</span>
      </div>
    </section>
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
