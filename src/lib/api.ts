import { NextResponse } from "next/server";
import type { Result } from "@/domain/result";

export function jsonResult<T>(result: Result<T>, successStatus = 200) {
  if (!result.ok) {
    const status =
      result.error.code === "NOT_FOUND"
        ? 404
        : result.error.code === "CONFLICT"
          ? 409
          : result.error.code === "INSUFFICIENT_STOCK" ||
              result.error.code === "QUALITY_BLOCKED"
            ? 422
            : 400;
    return NextResponse.json(
      { ok: false as const, error: result.error },
      { status },
    );
  }
  return NextResponse.json(
    { ok: true as const, value: result.value, warnings: result.warnings },
    { status: successStatus },
  );
}

export function jsonOk<T>(value: T, status = 200) {
  return NextResponse.json({ ok: true as const, value }, { status });
}

export function jsonError(
  code: string,
  message: string,
  status = 400,
  details?: unknown,
) {
  return NextResponse.json(
    { ok: false as const, error: { code, message, details } },
    { status },
  );
}
