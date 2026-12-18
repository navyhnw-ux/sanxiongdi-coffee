/**
 * Pure interpretation of a NowPay duration consult business response.
 * This is NOT a signature verifier or an entitlement writer. The caller MUST
 * first verify the provider response and bind it to the original server request
 * (configured product and stable authorized buyer), then interpret its result.
 */
export type NowpayDurationDecision =
  | { kind: "active"; startsAt: string; endsAt: string }
  | { kind: "purchase_required" }
  | { kind: "denied" }
  | { kind: "unavailable" };

/** NowPay returns calendar timestamps in Asia/Shanghai, not UTC. */
function parseProviderTime(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return null;
  const instant = Date.parse(value.replace(" ", "T") + "+08:00");
  if (!Number.isFinite(instant)) return null;
  const roundtrip = new Date(instant + 8 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
  return roundtrip === value ? instant : null;
}

export function interpretVerifiedNowpayDuration(
  result: unknown,
  nowMs: number,
): NowpayDurationDecision {
  if (!result || typeof result !== "object" || Array.isArray(result) || !Number.isFinite(nowMs)) {
    return { kind: "unavailable" };
  }
  const data = result as Record<string, unknown>;
  if (data.code !== "10000") return { kind: "unavailable" };
  if (data.decision === "DENY") return { kind: "denied" };
  if (data.decision === "PURCHASE_REQUIRED") {
    return data.capability_status === "ENABLED" ? { kind: "purchase_required" } : { kind: "denied" };
  }
  if (data.decision !== "ALLOW") return { kind: "unavailable" };
  // Existing rights may survive product delisting. Never extend or invent
  // dates locally; an absent interval (e.g. a buyout offer) is not a duration.
  const start = parseProviderTime(data.valid_from);
  const end = parseProviderTime(data.valid_until);
  if (start === null || end === null || end <= start) return { kind: "unavailable" };
  if (nowMs < start || nowMs >= end) return { kind: "denied" };
  return { kind: "active", startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() };
}
