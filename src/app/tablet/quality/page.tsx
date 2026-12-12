"use client";

import { useEffect, useState } from "react";
import { CUPPING_QUALITY_DECISION_LABEL, type CuppingQualityDecision } from "@/domain/cupping";
import { TabletQualityDesk } from "@/components/tablet/tablet-quality-desk";
import { QUALITY_STATUS_LABEL } from "@/components/cupping/cupping-labels";
import type { QualityStatus } from "@/domain/types";
import { TabletGate, useTabletSession } from "@/components/tablet/tablet-session";
import { TabletAlert, TabletEmpty, TabletSkeleton } from "@/components/tablet/tablet-states";
import { DemoBadge } from "@/components/ui/demo-badge";
import { counterStudioHeaders } from "@/lib/tablet-counter";

type Row = {
  session: {
    id: string;
    status: string;
    qualityDecision: CuppingQualityDecision | null;
    appliedQualityStatus: QualityStatus | null;
    totalScore: number | null;
    isDemo: boolean;
  };
  roastedLotCode: string;
  roastBatchCode: string;
};

const SESSION_LABEL: Record<string, string> = {
  draft: "草稿",
  scored: "已评分",
  submitted: "已提交",
};

export default function TabletQualityPage() {
  const session = useTabletSession();
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showScores, setShowScores] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (session.phase !== "ready" || !session.studioId) return;
    const headers = counterStudioHeaders(session.studioId);
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/cupping-sessions", { signal: controller.signal, cache: "no-store", headers });
        const body = (await response.json()) as { ok?: boolean; value?: Row[]; error?: { message?: string } };
        if (!response.ok || !body.ok) {
          setError(body.error?.message || "杯测没有读到。");
          return;
        }
        setRows(body.value ?? []);
        setError(null);
      } catch {
        if (!controller.signal.aborted) setError("网络断开，杯测没有刷新。");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [session.phase, session.studioId, reloadKey]);

  return (
    <TabletGate>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-medium">杯测与放行</h1>
        <button
          type="button"
          className="min-h-11 border border-border px-3"
          aria-pressed={showScores}
          onClick={() => setShowScores((value) => !value)}
        >
          {showScores ? "隐藏分数" : "显示分数（仅工作室）"}
        </button>
      </div>
      <p className="text-sm text-text-secondary">分数默认不出现在列表。评分和放行在本页提交，不离开平板。</p>
      {loading ? <TabletSkeleton /> : null}
      {error ? <TabletAlert tone="danger" title="杯测" body={error} /> : null}
      {!loading && rows.length === 0 ? (
        <TabletEmpty title="没有杯测" description="新建杯测在杯测工作区完成。" />
      ) : (
        <ul className="border border-border bg-bg-elevated">
          {rows.map((row) => (
            <li key={row.session.id} className="tablet-pay-line">
              <span>
                <strong className="font-num tabular-nums">{row.roastBatchCode}</strong>
                <span className="ml-2">{row.roastedLotCode}</span>
                {row.session.isDemo ? <DemoBadge /> : null}
              </span>
              <span className="flex items-center gap-2">
                <span>{SESSION_LABEL[row.session.status] ?? row.session.status}</span>
                <span>
                  {row.session.qualityDecision
                    ? CUPPING_QUALITY_DECISION_LABEL[row.session.qualityDecision]
                    : "待检"}
                </span>
                <span>
                  {row.session.appliedQualityStatus
                    ? QUALITY_STATUS_LABEL[row.session.appliedQualityStatus]
                    : "未改质量状态"}
                </span>
                {showScores ? (
                  <span className="font-num tabular-nums">{row.session.totalScore ?? "—"}</span>
                ) : null}
                <button
                  type="button"
                  className="min-h-11 border border-border px-3"
                  onClick={() => setOpenId(row.session.id)}
                >
                  {row.session.status === "submitted" ? "查看" : "评分放行"}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {openId ? (
        <TabletQualityDesk
          sessionId={openId}
          onSubmitted={() => {
            setOpenId(null);
            setReloadKey((value) => value + 1);
          }}
        />
      ) : null}
    </TabletGate>
  );
}
