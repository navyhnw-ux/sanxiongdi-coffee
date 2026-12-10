"use client";

import { counterStudioHeaders } from "@/lib/tablet-counter";
import { canSettleCounter } from "@/lib/tablet-scene";
import { useTabletSession } from "./tablet-session";

import { useEffect, useState } from "react";
import {
  CUPPING_QUALITY_DECISION_LABEL,
  type CuppingAttributeDef,
  type CuppingQualityDecision,
} from "@/domain/cupping";
import { explainDomainError } from "@/lib/domain-errors";
import { TabletAlert } from "./tablet-states";
import { TabletButton, TabletDialog } from "./ui/tablet-controls";

type Detail = {
  session: { id: string; status: string };
  scores: Array<{ attributeKey: string; score: number }>;
  template: { attributes: CuppingAttributeDef[] };
};

const DECISIONS: CuppingQualityDecision[] = [
  "released",
  "retest",
  "quarantined",
  "rejected",
  "keep_pending",
];

export function TabletQualityDesk({
  sessionId,
  onSubmitted,
}: {
  sessionId: string;
  onSubmitted: () => void;
}) {
  const session = useTabletSession();
  const { studioId } = session;
  const canWrite = session.canUse("coreWrite") && canSettleCounter(session.role) && session.phase === "ready" && session.online;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<CuppingQualityDecision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!studioId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/cupping-sessions/${sessionId}`, {
          signal: controller.signal,
          headers: counterStudioHeaders(studioId),
          cache: "no-store",
        });
        const body = (await response.json()) as { ok?: boolean; value?: Detail; error?: { message?: string } };
        if (!response.ok || !body.ok || !body.value) {
          setError(body.error?.message || "这条杯测没有读到。");
          return;
        }
        setDetail(body.value);
        const next: Record<string, string> = {};
        for (const attribute of body.value.template.attributes) {
          const saved = body.value.scores.find((item) => item.attributeKey === attribute.key);
          next[attribute.key] = saved ? String(saved.score) : "";
        }
        setScores(next);
        setError(null);
      } catch {
        if (!controller.signal.aborted) setError("网络断开，杯测明细没有刷新。这不是已放行。");
      }
    })();
    return () => controller.abort();
  }, [sessionId, reloadKey, studioId]);

  function scorePayload() {
    if (!detail) return null;
    const payload: Array<{ attributeKey: string; score: number }> = [];
    for (const attribute of detail.template.attributes) {
      const raw = scores[attribute.key]?.trim() ?? "";
      if (!raw) {
        setError(`请先填写${attribute.labelZh}。`);
        return null;
      }
      const score = Number(raw);
      if (!Number.isFinite(score) || score < attribute.min || score > attribute.max) {
        setError(`${attribute.labelZh}须在 ${attribute.min}–${attribute.max}。`);
        return null;
      }
      payload.push({ attributeKey: attribute.key, score });
    }
    return payload;
  }

  async function saveScores() {
    if (!studioId || !canWrite || busy) return;
    const payload = scorePayload();
    if (!payload) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/cupping-sessions/${sessionId}`, {
        method: "PATCH",
        headers: counterStudioHeaders(studioId, { "content-type": "application/json" }),
        body: JSON.stringify({ scores: payload }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: { code?: string; message?: string } };
      if (!response.ok || !body.ok) {
        setError(explainDomainError(body.error?.code, body.error?.message) || "评分没有保存。");
        return;
      }
      setError(null);
    } catch {
      setError("网络断开，评分是否保存尚未确认。请重新读取后再提交。");
    } finally {
      setBusy(false);
    }
  }

  function ask(decision: CuppingQualityDecision) {
    if (!studioId || !canWrite || busy) return;
    if (decision === "keep_pending") {
      void submit(decision, false);
      return;
    }
    setPending(decision);
  }

  async function submit(decision: CuppingQualityDecision, confirmChange: boolean) {
    if (!studioId || !canWrite || busy) return;
    setPending(null);
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/cupping-sessions/${sessionId}/submit`, {
        method: "POST",
        headers: counterStudioHeaders(studioId, { "content-type": "application/json" }),
        body: JSON.stringify({
          qualityDecision: decision,
          confirmInventoryQualityChange: confirmChange,
        }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: { code?: string; message?: string } };
      if (!response.ok || !body.ok) {
        setError(explainDomainError(body.error?.code, body.error?.message) || "放行没有提交。质量状态未改。");
        return;
      }
      onSubmitted();
    } catch {
      setError("网络断开，放行结果未确认。请重新读取，不要当成已经放行。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tablet-counter-panel" aria-label="杯测提交">
      <h2 className="text-base font-medium">评分与放行</h2>
      {!detail ? <p>正在读取这条杯测。</p> : null}
      {detail?.session.status === "submitted" ? <p>这条杯测已经提交，不能再次放行。</p> : null}
      {detail && detail.session.status !== "submitted" ? (
        <>
          <ul className="flex flex-col">
            {detail.template.attributes.map((attribute) => (
              <li key={attribute.key} className="tablet-pay-line">
                <span>{attribute.labelZh}</span>
                <input
                  className="w-24 border border-border bg-background px-2 text-right tabular-nums"
                  inputMode="decimal"
                  aria-label={attribute.labelZh}
                  value={scores[attribute.key] ?? ""}
                  onChange={(event) =>
                    setScores((current) => ({ ...current, [attribute.key]: event.target.value }))
                  }
                />
              </li>
            ))}
          </ul>
          <TabletButton busy={busy} disabled={!canWrite} onClick={() => void saveScores()}>保存评分</TabletButton>
          <div className="flex flex-wrap gap-2">
            {DECISIONS.map((decision) => (
              <TabletButton key={decision} disabled={busy || !canWrite} onClick={() => ask(decision)}>
                {CUPPING_QUALITY_DECISION_LABEL[decision]}
              </TabletButton>
            ))}
          </div>
        </>
      ) : null}
      {error ? (
        <>
          <TabletAlert tone="danger" title="没有提交成功" body={error} />
          <TabletButton onClick={() => setReloadKey((value) => value + 1)}>重新读取</TabletButton>
        </>
      ) : null}
      <TabletDialog
        open={pending != null}
        title="确认质量状态"
        body={
          pending
            ? `确认把这批熟豆标为${CUPPING_QUALITY_DECISION_LABEL[pending]}？取消则不改库存。`
            : ""
        }
        confirmLabel="确认提交"
        busy={busy} disabled={!canWrite}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) void submit(pending, true);
        }}
      />
    </section>
  );
}
