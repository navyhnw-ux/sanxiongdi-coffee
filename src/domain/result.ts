export type DomainErrorCode =
  | "INVALID_INPUT"
  | "UNIT_MISMATCH"
  | "INSUFFICIENT_DATA"
  | "TIME_NOT_MONOTONIC"
  | "DUPLICATE_TIMESTAMP"
  | "LARGE_DATA_GAP"
  | "INVALID_EVENT_ORDER"
  | "NEGATIVE_QUANTITY"
  | "INSUFFICIENT_STOCK"
  | "QUALITY_BLOCKED"
  | "CONFLICT"
  | "NOT_FOUND"
  | "UNAUTHENTICATED"
  | "ENTITLEMENT_REQUIRED"
  | "FORBIDDEN"
  | "COST_UNAVAILABLE"
  | "RPC_FAILED";

export type Result<T> =
  | { ok: true; value: T; warnings: string[] }
  | {
      ok: false;
      error: { code: DomainErrorCode; message: string; details?: unknown };
    };

export function ok<T>(value: T, warnings: string[] = []): Result<T> {
  return { ok: true, value, warnings };
}

export function err<T>(
  code: DomainErrorCode,
  message: string,
  details?: unknown,
): Result<T> {
  return { ok: false, error: { code, message, details } };
}

/** 供事务层识别 Result.err，避免业务失败仍 COMMIT。 */
export function isResultErr(
  value: unknown,
): value is Extract<Result<unknown>, { ok: false }> {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    (value as { ok: unknown }).ok === false
  );
}
