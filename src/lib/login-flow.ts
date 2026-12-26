const APP_ORIGIN = "https://login.local";

export function safeLoginDestination(value: string | null | undefined): string {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\") ||
      Array.from(value).some((character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127)) return "/";
  try {
    const url = new URL(value, APP_ORIGIN);
    // Normalize before checking route boundaries. Reject encoded path separators,
    // controls and nested escapes; query strings (including invite tokens) stay intact.
    if (/%(?:2f|5c|25)/i.test(url.pathname)) return "/";
    const path = decodeURIComponent(url.pathname);
    if (url.origin !== APP_ORIGIN || path.startsWith("//") || path.includes("\\") ||
        Array.from(path).some((character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127) ||
        /^\/(?:api|login|auth|reset-password)(?:\/|$)/i.test(path)) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

export function loginInviteDestination(invite: string | null, next?: string): string | null {
  const target = new URL(safeLoginDestination(next), APP_ORIGIN);
  const token = invite ?? (target.pathname === "/invite/accept" ? target.searchParams.get("token") : null);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? `/invite/accept?token=${token}` : null;
}

export function loginHref(destination: string, mode?: "password" | "magic" | "forgot" | "verify") {
  const query = new URLSearchParams({ next: safeLoginDestination(destination) });
  if (mode) query.set("mode", mode);
  return `/login?${query}`;
}

export function authMessage(raw: string, fallback = "登录暂不可用，请稍后重试"): string {
  const message = raw.toLowerCase();
  if (/invalid login|invalid credentials/.test(message)) return "邮箱或密码不正确";
  if (/email not confirmed|email_not_confirmed/.test(message)) return "邮箱尚未确认，请查收确认邮件";
  if (/otp.expired|token has expired/.test(message)) return "邮件链接已过期或已使用。请先用密码登录，若邮箱尚未验证，可再发送验证邮件。";
  if (/magic link|flow state|session.*missing|code.verifier|pkce/.test(message)) return "此浏览器无法自动登录，请使用注册时设置的密码继续。";
  if (/rate limit|too many|over_email_send_rate_limit/.test(message)) return "尝试过于频繁，请稍后再试";
  if (/network|fetch|timeout/.test(message)) return "网络连接异常，请检查连接后重试";
  if (/password should be|weak.password/.test(message)) return "新密码不符合要求，请尝试更长且不易猜到的密码";
  return fallback;
}

export function inviteLoginHref(token: string, mode: "password" | "register") {
  if (!loginInviteDestination(token)) return "/login";
  return "/login?" + new URLSearchParams({ invite: token, mode }).toString();
}

export function pastedInvitePath(value: string, origin: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.origin !== origin || url.username || url.password || url.pathname !== "/invite/accept" ||
        url.searchParams.getAll("token").length !== 1) return null;
    return loginInviteDestination(url.searchParams.get("token"));
  } catch {
    return null;
  }
}

// A form POST from the private invitation page may carry Origin: null.
// Use a same-origin fetch and never forward the invitation or follow redirects.
export async function leaveInvitationAccount() {
  const response = await fetch("/auth/logout", {
    method: "POST",
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    referrerPolicy: "origin",
    redirect: "error",
  });
  if (!response.ok || !(await response.json()).ok) throw new Error("LOGOUT_FAILED");
}

export type EmailReturn = "password" | "link" | "unavailable";

export function emailReturnReason(code?: string, status?: number): EmailReturn {
  if (code === "otp_expired") return "link";
  if (status === 0 || status === 429 || (status !== undefined && status >= 500)) return "unavailable";
  // A missing PKCE verifier or a spent authorization code says nothing about
  // whether the email address has already been confirmed.
  return "password";
}

export function emailLoginPath(next: string, reason: EmailReturn) {
  return loginHref(next, "password") + "&email_return=" + reason;
}

export function emailReturnMessage(reason: string | null): string | null {
  if (reason === "password") return "此浏览器未能自动登录。请用注册邮箱和密码登录，无需重新注册。";
  if (reason === "link") return "这封邮件的链接已过期或已使用。请先用密码登录，若邮箱尚未验证，可再发送验证邮件。";
  if (reason === "unavailable") return "验证服务暂时不可用。请稍后用密码登录，或在原浏览器重试。";
  return null;
}

export function parseEmailOtp(value: string): string | null {
  const token = value.trim();
  return /^[0-9]{6}$/.test(token) ? token : null;
}

export function signupOtpError(code?: string, status?: number): string {
  if (status === 429 || code === "over_request_rate_limit" || code === "over_email_send_rate_limit") {
    return "验证尝试过于频繁，请稍后再试。";
  }
  if (status === 0 || (status !== undefined && status >= 500)) {
    return "验证服务暂时不可用，请稍后重试。";
  }
  if (code === "otp_expired" || code === "validation_failed") {
    return "验证码错误、已使用或过期。请使用最新验证码，或在已验证时直接用密码登录。";
  }
  return "暂时无法验证此邮箱。请核对邮箱和最新验证码，或使用密码登录。";
}

// The template starts at SiteURL and carries the provider-validated RedirectTo.
// Only extract the local destination, never navigate to the supplied absolute URL.
export function verificationDestination(next: unknown, redirectTo: unknown): string {
  if (typeof next === "string") return safeLoginDestination(next);
  if (typeof redirectTo !== "string") return "/";
  try {
    const url = new URL(redirectTo);
    if (!["http:", "https:"].includes(url.protocol) || url.pathname !== "/auth/verify") return "/";
    return safeLoginDestination(url.searchParams.get("next"));
  } catch {
    return "/";
  }
}
