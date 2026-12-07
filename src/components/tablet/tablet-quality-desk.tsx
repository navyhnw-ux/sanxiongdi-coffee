"use client";

import { useEffect, useState } from "react";
import {
  CUPPING_QUALITY_DECISION_LABEL,
  type CuppingAttributeDef,
  type CuppingQualityDecision,
} from "@/domain/cupping";
import { explainDomainError } from "@/lib/domain-errors";
import { TabletAlert } from "./tablet-states";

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
  const [detail, setDetail] = useState<Detail | null>(null);
  const [scores, setScores] = useState<Record<string, string>>({});
  const [confirmChange, setConfirmChange] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/cupping-sessions/${sessionId}`, {
          signal: controller.signal,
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
  }, [sessionId]);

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
    if (busy) return;
    const payload = scorePayload();
    if (!payload) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/cupping-sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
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

  async function submit(decision: CuppingQualityDecision) {
    if (busy) return;
    if (decision !== "keep_pending" && !confirmChange) {
      setError("改写熟豆质量状态前，请先确认。");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/cupping-sessions/${sessionId}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          qualityDecision: decision,
          confirmInventoryQualityChange: decision !== "keep_pending" && confirmChange,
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
          <button type="button" className="min-h-11 border border-border" disabled={busy} onClick={() => void saveScores()}>
            {busy ? "正在保存…" : "保存评分"}
          </button>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmChange}
              onChange={(event) => setConfirmChange(event.target.checked)}
            />
            确认改写这批熟豆的质量状态
          </label>
          <div className="flex flex-wrap gap-2">
            {DECISIONS.map((decision) => (
              <button
                key={decision}
                type="button"
                className="min-h-11 border border-border px-3"
                disabled={busy}
                onClick={() => void submit(decision)}
              >
                {CUPPING_QUALITY_DECISION_LABEL[decision]}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {error ? <TabletAlert tone="danger" title="没有提交成功" body={error} /> : null}
    </section>
  );
}
