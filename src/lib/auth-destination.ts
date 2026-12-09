const BASE = "https://auth.internal";

export function safeAuthDestination(input: string | null | undefined): string {
  if (!input?.startsWith("/") || input.startsWith("//") || /[\\\\\u0000-\u0020\u007f]/.test(input)) return "/";
  try {
    const url = new URL(input, BASE);
    if (url.origin !== BASE || /^\/(?:api|auth)(?:\/|$)/.test(url.pathname)) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}
