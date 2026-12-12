const TOKEN = /^[A-Za-z0-9_-]{22,32}$/;
const STOREFRONT = /^[A-Za-z0-9_-]{1,96}$/;

export type SceneRead = { ok: true; token: string; storefront?: string } | { ok: false; reason: string };

/** scene 只接受短追溯码，不接受 JSON、订单号或内部 id。 */
export function readSceneToken(raw: string, routeStorefront?: string): SceneRead {
  const value = raw.trim();
  if (!value) return { ok: false, reason: "请扫描包装上的追溯二维码，或输入追溯码。" };
  let token = value;
  let storefront = routeStorefront;
  const label = /^v3\.([A-Za-z0-9_-]{1,96})\.([A-Za-z0-9_-]{22,32})$/.exec(value);
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      token = url.searchParams.get("scene") || url.searchParams.get("code") || "";
      const scoped = url.searchParams.getAll("storefront");
      if (scoped.length > 1 || (scoped.length === 1 && storefront !== undefined && storefront !== scoped[0])) {
        return { ok: false, reason: "二维码店铺信息不一致，请重新扫码。" };
      }
      storefront = scoped[0] ?? storefront;
    } catch {
      return { ok: false, reason: "追溯码格式有误。scene 只接受短追溯码。" };
    }
    if (!token) return { ok: false, reason: "二维码没有携带追溯码。" };
  } else if (label) {
    if (storefront !== undefined && storefront !== label[1]) return { ok: false, reason: "二维码店铺信息不一致，请重新扫码。" };
    storefront = label[1];
    token = label[2];
  } else if (/[?&=]/.test(value) || value.startsWith("{") || value.startsWith("[")) {
    return { ok: false, reason: "追溯码格式有误。scene 只接受短追溯码。" };
  }
  token = token.trim();
  if (!TOKEN.test(token)) return { ok: false, reason: "追溯码格式有误，请核对包装或重新扫码。" };
  if (storefront !== undefined && !STOREFRONT.test(storefront)) return { ok: false, reason: "二维码店铺编号有误。" };
  return storefront ? { ok: true, token, storefront } : { ok: true, token };
}
