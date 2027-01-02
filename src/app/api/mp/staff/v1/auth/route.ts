import { authFailure, authenticateStaff, staffClient, StaffError, staffFailure, staffOk, staffSession } from "@/lib/mp-staff/auth";

import { requestLoginCode } from "@/lib/email-login";
import { parseEmailOtp, signupOtpError } from "@/lib/login-flow";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) throw new StaffError("INVALID_INPUT", "请求无效。", 400);
    if (["register", "resend", "verify", "forgot", "loginOtp"].includes(String(body.action))) {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (email.length > 254 || !/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(email)) {
        throw new StaffError("INVALID_INPUT", "请输入有效邮箱。", 400);
      }
      const client = staffClient();
      // Same Web confirmation/recovery endpoints; never accept a redirect from
      // the request body. Production is pinned, preview uses the deployment origin.
      const origin = process.env.VERCEL_ENV === "production" ? "https://app.tbcoffeeos.com" : new URL(request.url).origin;
      const verifyUrl = new URL("/auth/verify?next=%2F", origin).href;
      // The project's Site URL and existing confirmation template remain authoritative.
      if (body.action === "loginOtp") {
        const error = await requestLoginCode(client.auth, email, verifyUrl);
        if (error) throw authFailure(error);
        return staffOk({ verificationRequired: true });
      }
      if (body.action === "register") {
        const password = typeof body.password === "string" ? body.password : "";
        if (password.length < 12 || password.length > 1024) throw new StaffError("INVALID_INPUT", "密码至少 12 个字符。", 400);
        const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: verifyUrl } });
        if (error && !["user_already_exists", "email_exists"].includes(error.code ?? "")) {
          if (error.code === "weak_password") throw new StaffError("INVALID_INPUT", "密码不符合安全要求。", 400);
          throw authFailure(error);
        }
        // Confirmation must not be accidentally weakened by a provider setting.
        // Even an existing confirmed account must use password login; no signup
        // endpoint returns a session absent explicit OTP verification.
        if (data?.session) await client.auth.signOut({ scope: "local" });
        return staffOk({ verificationRequired: true });
      }
      if (body.action === "resend") {
        const { error } = await client.auth.resend({ type: "signup", email, options: { emailRedirectTo: verifyUrl } });
        if (error && !["user_already_exists", "email_exists", "user_not_found"].includes(error.code ?? "")) throw authFailure(error);
        return staffOk({ verificationRequired: true });
      }
      if (body.action === "verify") {
        const token = typeof body.otp === "string" ? parseEmailOtp(body.otp) : null;
        if (!token) throw new StaffError("INVALID_INPUT", "请输入邮件中的 6 位数字验证码。", 400);
        const { data, error } = await client.auth.verifyOtp({ email, token, type: "email" });
        if (error) throw new StaffError("OTP_INVALID", signupOtpError(error.code, error.status), error.status === 429 ? 429 : error.status && error.status >= 500 ? 503 : 400);
        return staffOk(staffSession(data.session));
      }
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: new URL("/auth/confirm", origin).href });
      if (error && error.code !== "user_not_found") throw authFailure(error);
      return staffOk({ recoveryRequested: true });
    }
    if (body.action === "login") {
      const email = typeof body.email === "string" ? body.email.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!email || email.length > 254 || !password || password.length > 1024) {
        throw new StaffError("INVALID_INPUT", "请输入有效邮箱和密码。", 400);
      }
      const client = staffClient();
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw authFailure(error);
      return staffOk(staffSession(data.session));
    }
    if (body.action === "refresh") {
      const refreshToken = typeof body.refreshToken === "string" ? body.refreshToken : "";
      if (!refreshToken || refreshToken.length > 8192) throw new StaffError("UNAUTHENTICATED", "请重新登录。", 401);
      const client = staffClient();
      const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
      if (error) throw authFailure(error);
      return staffOk(staffSession(data.session));
    }
    if (body.action === "logout") {
      const { client, token } = await authenticateStaff(request);
      // Auth logout uses this user's access token, never a service-role credential.
      const { error } = await client.auth.admin.signOut(token, "local");
      if (error) throw authFailure(error);
      return staffOk({ signedOut: true });
    }
    throw new StaffError("INVALID_INPUT", "不支持此员工认证操作。", 400);
  } catch (error) {
    return staffFailure(error);
  }
}
