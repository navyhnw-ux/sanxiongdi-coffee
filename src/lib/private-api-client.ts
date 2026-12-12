export async function requestPrivateApi<T>(path: string, request?: object, signal?: AbortSignal, method: "POST" | "PATCH" = "POST"): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    signal,
    ...(request ? {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    } : {}),
  });
  const result = await response.json().catch(() => null) as
    { ok: true; value: T } | { ok: false; error: { message: string } } | null;
  if (response.ok && result?.ok) return result.value;
  throw new Error(result && !result.ok ? result.error.message : "服务暂时不可用，请重试。");
}
