import Taro from "@tarojs/taro";

export type StaffRole = "owner" | "manager" | "roaster" | "viewer";
export type Workspace = { id: string; name: string; role: StaffRole };
export type StaffContext = { studioId: string; name: string; role: StaffRole; canReadRecipes: boolean; canWrite: boolean };
export type StaffSession = { accessToken: string; refreshToken: string; expiresAt: number; email: string };
export type Stock = { onHand: number; available: number; reserved: number; pending: number; rejected: number; quarantined: number };
export type GreenLot = Stock & {
  id: string; code: string; name: string; origin: string; process: string | null; variety: string | null;
  supplier: string | null; receivedDate: string | null;
  locations: Array<Stock & { location: string; released: number }>;
};
export type RoastLot = { id: string; code: string; batch: string | null; status: string; onHand: number; createdAt: string };
export type FinishedLot = Stock & { demo: boolean; id: string; code: string; name: string; status: string; netWeight: number | null; createdAt: string };
export type RoastedStock = { roasted: RoastLot[]; finished: FinishedLot[] };
export type RecipeSummary = { demo: boolean; id: string; name: string; code: string; mode: string; versions: Array<{ id: string; label: string; status: string; baseWeight: number }> };
export type RecipeVersion = { demo: boolean; id: string; recipeId: string; name: string; mode: string; label: string; status: string; baseWeight: number; ingredients: Array<{ id: string; name: string; kind: string; ratioBps: number }> };
export type RecipePlan = { versionId: string; basis: string; grams: number; lines: Array<{ lineNo: number; name: string; plannedGrams: number; targetRatioBps: number }> };
export type Receipt = { id: string; createdAt: string; notes: string | null; lines: Array<{ lot: string; location: string; grams: number; quality: string }> };
export type StaffResponse<T> = { context: StaffContext; items: T };

export class StaffApiError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) {
    super(message);
  }
}

// Staff access and refresh tokens exist only in JS memory; never write them to
// shopper storage, wx storage, localStorage, URL parameters or logs.
let session: StaffSession | null = null;
let generation = 0;
let rotation: Promise<StaffSession> | null = null;
const base = "/api/mp/staff/v1";

export function getStaffSession() { return session; }
export function clearStaffSession() {
  generation++;
  rotation = null;
  session = null;
}

async function request<T>(path: string, method: "GET" | "POST", data?: Record<string, unknown>, token?: string): Promise<T> {
  let response: Taro.request.SuccessCallbackResult<unknown>;
  try {
    const header: Record<string, string> = { "content-type": "application/json" };
    if (token) header.authorization = `Bearer ${token}`;
    response = await Taro.request({
      url: `${TARO_APP_API_BASE.replace(/\/$/, "")}${base}${path}`,
      method, data, header, timeout: 15000,
    });
  } catch {
    throw new StaffApiError("NETWORK", "连接失败，请检查网络并重试。", 0);
  }
  const body = response.data as { ok?: boolean; value?: T; error?: { code?: string; message?: string } } | null;
  if (response.statusCode >= 400 || !body?.ok || body.value === undefined) {
    throw new StaffApiError(body?.error?.code ?? "REQUEST_FAILED",
      body?.error?.message ?? "服务暂不可用，请稍后重试。", response.statusCode);
  }
  return body.value;
}

async function startSession(path: "/auth" | "/auth/wechat", body: Record<string, unknown>) {
  clearStaffSession();
  const currentGeneration = generation;
  const value = await request<StaffSession>(path, "POST", body);
  if (generation !== currentGeneration) throw new StaffApiError("SESSION_CHANGED", "登录已取消。", 401);
  if (!value?.accessToken || !value.refreshToken || !value.email || !Number.isFinite(value.expiresAt))
    throw new StaffApiError("INVALID_SESSION", "未收到有效会话，请重新登录。", 401);
  session = value;
  return value;
}

export function loginStaff(email: string, password: string) {
  return startSession("/auth", { action: "login", email, password });
}

async function wxCode() {
  const result = await Taro.login().catch(() => null);
  if (!result?.code) throw new StaffApiError("WX_LOGIN_FAILED", "无法取得微信登录凭证，请重试或使用邮箱。", 400);
  return result.code;
}

export async function sendWechatOtp() {
  return request<{verificationRequired: true}>("/auth/wechat", "POST", { action: "send", code: await wxCode() });
}

export async function verifyWechatOtp(otp: string) {
  return startSession("/auth/wechat", { action: "verify", code: await wxCode(), otp });
}

export async function staffWechat(action: "bind" | "unbind" | "status") {
  const before = generation;
  const code = action === "bind" ? await wxCode() : undefined;
  if (before !== generation) throw new StaffApiError("SESSION_CHANGED", "登录会话已变化。", 401);
  return authorized<{linked: boolean}>("/auth/wechat", "POST", { action, code });
}

export function staffSummary(studioId: string) {
  return authorized<StaffResponse<GreenLot[]> & {bulkGrams?: number | null}>(
    "?resource=green&summary=1&studioId=" + encodeURIComponent(studioId), "GET");
}

async function validSession(): Promise<StaffSession> {
  if (!session) throw new StaffApiError("UNAUTHENTICATED", "请登录工作室账号。", 401);
  if (session.expiresAt > Math.floor(Date.now() / 1000) + 45) return session;
  if (rotation) return rotation;
  const currentGeneration = generation;
  const old = session;
  rotation = request<StaffSession>("/auth", "POST", { action: "refresh", refreshToken: old.refreshToken })
    .then(value => {
      if (generation !== currentGeneration) throw new StaffApiError("SESSION_CHANGED", "登录会话已变化。", 401);
      session = value;
      return value;
    }).catch((error: unknown) => {
      if (generation === currentGeneration && error instanceof StaffApiError && (error.status === 401 || error.status === 403)) clearStaffSession();
      throw error;
    }).finally(() => { if (generation === currentGeneration) rotation = null; });
  return rotation;
}

async function authorized<T>(path: string, method: "GET" | "POST", data?: Record<string, unknown>): Promise<T> {
  const currentGeneration = generation;
  const active = await validSession();
  try {
    const value = await request<T>(path, method, data, active.accessToken);
    if (currentGeneration !== generation) throw new StaffApiError("SESSION_CHANGED", "登录会话已变化。", 401);
    return value;
  } catch (error) {
    if (currentGeneration === generation && error instanceof StaffApiError &&
      ((error.status === 401 && error.code !== "WX_LOGIN_FAILED") || error.code === "EMAIL_UNVERIFIED")) clearStaffSession();
    throw error;
  }
}

export function listStaffWorkspaces() {
  return authorized<Workspace[]>("?resource=workspaces", "GET");
}

export function staffGet<T>(resource: string, studioId: string, versionId?: string) {
  const query = `?resource=${encodeURIComponent(resource)}&studioId=${encodeURIComponent(studioId)}${versionId ? `&versionId=${encodeURIComponent(versionId)}` : ""}`;
  return authorized<T>(query, "GET");
}

export function staffPost<T>(data: Record<string, unknown>) {
  return authorized<T>("", "POST", data);
}

export async function logoutStaff() {
  try {
    if (session) await authorized<{ signedOut: boolean }>("/auth", "POST", { action: "logout" });
  } finally {
    clearStaffSession();
  }
}

export type ReceiptOptions = { lots: Array<{id: string; name: string}>; locations: Array<{id: string; name: string}> };
export type RoastTask = { id: string; code: string; status: string; events: string[]; lines: Array<{id: string; name: string; location: string; grams: number; issued: number; returned: number; valid: boolean}> };

export async function registerStaff(email: string, password: string) {
  return request<{verificationRequired: boolean}>("/auth", "POST", {action:"register", email, password});
}
export async function resendStaffVerification(email: string, kind: "signup" | "login" = "signup") {
  return request<{verificationRequired: boolean}>("/auth", "POST", {action:kind === "login" ? "loginOtp" : "resend", email});
}
export function verifyStaffEmail(email: string, otp: string) {
  return startSession("/auth", {action:"verify",email,otp});
}
export async function recoverStaffPassword(email: string) {
  return request<{recoveryRequested:boolean}>("/auth","POST",{action:"forgot",email});
}
export type StudioApplication = {id: string; name: string; status: string; reason: string | null; submittedAt: string};
export function listStaffApplications() {
  return authorized<StudioApplication[]>("?resource=applications","GET");
}
export type ProductionWorkspace = {
  stock: RoastedStock;
  tasks: RoastTask[];
  options: ReceiptOptions;
  machines: Array<{id:string;name:string}>;
  profiles: Array<{id:string;name:string}>;
  suppliers: Array<{id:string;name:string}>;
  products: Array<{id:string;name:string}>;
  recipes: RecipeSummary[];
  versions: Array<{id:string;name:string;label:string;status:string;baseWeight:number;mode:string;demo:boolean;lines:Array<{id:string;name:string;ratioBps:number}>}>;
  balances: Array<Stock & {lotId:string;locationId:string;released:number}>;
  boms: Array<{id:string;name:string;netWeight:number;lossBps:number}>;
  templates: Array<{id:string;name:string;attributes:Array<{key:string;labelZh:string;min:number;max:number;step:number}>}>;
};
