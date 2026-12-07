const TOKEN = /^[A-Za-z0-9_-]{22,32}$/;

export type SceneRead = { ok: true; token: string } | { ok: false; reason: string };

/** scene 只接受短追溯码，不接受 JSON、订单号或内部 id。 */
export function readSceneToken(raw: string): SceneRead {
  const value = raw.trim();
  if (!value) return { ok: false, reason: "请扫描包装上的追溯二维码，或输入追溯码。" };
  let token = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      token = url.searchParams.get("scene") || url.searchParams.get("code") || "";
    } catch {
      return { ok: false, reason: "追溯码格式有误。scene 只接受短追溯码。" };
    }
    if (!token) return { ok: false, reason: "二维码没有携带追溯码。" };
  } else if (/[?&=]/.test(value) || value.startsWith("{") || value.startsWith("[")) {
    return { ok: false, reason: "追溯码格式有误。scene 只接受短追溯码。" };
  }
  token = token.trim();
  if (!TOKEN.test(token)) return { ok: false, reason: "追溯码格式有误，请核对包装或重新扫码。" };
  return { ok: true, token };
}
