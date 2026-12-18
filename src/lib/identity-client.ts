export async function identityRequest<T>(body?: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/identity", body ? {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  } : { cache: "no-store" });
  const result = await response.json() as { ok: true; value: T } | { ok: false; error: { message: string } };
  if (!response.ok || !result.ok) {
    throw new Error(result.ok ? "服务暂时不可用。" : result.error.message);
  }
  return result.value;
}
