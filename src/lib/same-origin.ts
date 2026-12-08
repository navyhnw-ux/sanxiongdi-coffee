export function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (!origin || (fetchSite !== null && fetchSite !== "same-origin")) return false;
  try {
    const requester = new URL(origin);
    const target = new URL(request.url);
    const host = request.headers.get("host") ?? target.host;
    const forwarded = request.headers.get("x-forwarded-proto");
    const protocol = forwarded === "https" || forwarded === "http" ? `${forwarded}:` : target.protocol;
    return requester.protocol === protocol && requester.host === host.toLowerCase() && origin === requester.origin;
  } catch {
    return false;
  }
}
