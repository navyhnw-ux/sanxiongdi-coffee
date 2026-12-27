import { authFailure, authenticateStaff, staffClient, StaffError, staffFailure, staffOk, staffSession } from "@/lib/mp-staff/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) throw new StaffError("INVALID_INPUT", "请求无效。", 400);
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
