"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  isRevokedRead,
  isStaleSnapshot,
  isStudioRoleValue,
  newestUpdatedAt,
  TABLET_POLL_MS,
} from "@/lib/tablet-follow";
import { clearTabletStaticCaches, TabletPwaStatus } from "./tablet-pwa";
import type { StudioRole } from "@/lib/studio-roles";
import { loginHref } from "@/lib/login-flow";
import { counterStudioHeaders } from "@/lib/tablet-counter";
import { cn } from "@/lib/utils";
import {
  TabletAlert,
  TabletRole,
  TabletSkeleton,
  TabletStatusBoard,
} from "./tablet-states";
import { ROLE_LABEL } from "@/lib/studio-roles";
import {
  canOpenAdmin,
  defaultTabletScene,
  isTabletScene,
  tabletNav,
  type TabletScene,
} from "@/lib/tablet-scene";

export type TabletMembership = {
  studioId: string;
  name: string;
  role: StudioRole;
};

export type TabletBatch = {
  id: string;
  batchCode: string;
  status: string;
  operatorName: string | null;
  updatedAt: string;
  plannedInputGrams: number | null;
};

type Phase =
  | "loading"
  | "unconfigured"
  | "unauthenticated"
  | "error"
  | "pick"
  | "forbidden"
  | "ready";

type TabletCapability = "coreWrite" | "counter";

type SessionValue = {
  phase: Phase;
  role: StudioRole | null;
  email: string | null;
  studioId: string | null;
  studioName: string | null;
  memberships: TabletMembership[];
  batches: TabletBatch[];
  online: boolean;
  canUse: (capability: TabletCapability) => boolean;
  lastSuccessAt: string | null;
  lastDataAt: string | null;
  stale: boolean;
  errorMessage: string | null;
  scene: TabletScene;
  setScene: (scene: TabletScene) => void;
  switchStudio: (studioId: string) => Promise<void>;
  refresh: () => Promise<void>;
};

const TabletSessionContext = createContext<SessionValue | null>(null);

type JsonResult =
  | { ok: true; value: unknown }
  | { ok: false; error?: { code?: string; message?: string } };

async function getJson(url: string, studioId?: string): Promise<{ status: number; body: JsonResult }> {
  const headers = studioId ? counterStudioHeaders(studioId) : undefined;
  const response = await fetch(url, { method: "GET", cache: "no-store", headers });
  const body = (await response.json().catch(() => ({ ok: false }))) as JsonResult;
  return { status: response.status, body };
}

function asBatches(value: unknown): TabletBatch[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    if (typeof item.id !== "string" || typeof item.batchCode !== "string") return [];
    return [
      {
        id: item.id,
        batchCode: item.batchCode,
        status: typeof item.status === "string" ? item.status : "",
        operatorName:
          typeof item.operatorName === "string" ? item.operatorName : null,
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : "",
        plannedInputGrams:
          typeof item.plannedInputGrams === "number" ? item.plannedInputGrams : null,
      },
    ];
  });
}

export function TabletSessionProvider({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [role, setRole] = useState<StudioRole | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [studioId, setStudioId] = useState<string | null>(null);
  const [studioName, setStudioName] = useState<string | null>(null);
  const [memberships, setMemberships] = useState<TabletMembership[]>([]);
  const [batches, setBatches] = useState<TabletBatch[]>([]);
  const [online, setOnline] = useState(true);
  const [entitlement, setEntitlement] = useState<{
    studioId: string;
    capabilities: Record<TabletCapability, boolean>;
  } | null>(null);
  const [lastSuccessAt, setLastSuccessAt] = useState<string | null>(null);
  const [lastDataAt, setLastDataAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scene, setSceneState] = useState<TabletScene>("roast");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const phaseRef = useRef(phase);
  const contextVersion = useRef(0);
  const switching = useRef(false);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const loadBatches = useCallback(async (expectedStudio: string, version: number, keepPrevious = false) => {
    let status = 0;
    let body: JsonResult;
    try {
      const result = await getJson("/api/roast-batches", expectedStudio);
      if (version !== contextVersion.current) return;
      status = result.status;
      body = result.body;
    } catch {
      if (version !== contextVersion.current) return;
      if (!keepPrevious) {
        setPhase("error");
        setBatches([]);
      }
      setErrorMessage("网络断开或服务无响应");
      return;
    }
    if (!body.ok) {
      if (isRevokedRead(status)) {
        setRole(null);
        setStudioId(null);
        setStudioName(null);
        setEntitlement(null);
        setLastSuccessAt(null);
        setLastDataAt(null);
        setBatches([]);
        setPhase(status === 401 ? "unauthenticated" : status === 403 ? "forbidden" : "pick");
        setErrorMessage(body.error?.message ?? "当前身份不能再查看这些批次");
        return;
      }
      if (!keepPrevious) {
        setPhase("error");
        setBatches([]);
      }
      setErrorMessage(body.error?.message ?? "服务端错误");
      return;
    }
    const rows = asBatches(body.value);
    const successAt = new Date().toISOString();
    setBatches(rows);
    setLastSuccessAt(successAt);
    setLastDataAt(newestUpdatedAt(rows.map((row) => row.updatedAt)));
    setPhase("ready");
    setErrorMessage(null);
  }, []);

  const canUse = useCallback(
    (capability: TabletCapability) => Boolean(
      studioId && entitlement?.studioId === studioId && entitlement.capabilities[capability] === true,
    ),
    [entitlement, studioId],
  );

  const loadContext = useCallback(async (version: number) => {
    setErrorMessage(null);
    const [membershipResult, syncResult, activeResult] = await Promise.all([
      getJson("/api/studio/memberships"),
      getJson("/api/studio/sync"),
      getJson("/api/studio/active"),
    ]);

    if (version !== contextVersion.current) return;
    let listed: TabletMembership[] = [];
    if (membershipResult.body.ok) {
      const value = membershipResult.body.value as {
        mode?: string;
        memberships?: Array<{ studioId?: string; name?: string; role?: string }>;
      };
      if (value.mode === "local") {
        setPhase("unconfigured");
        setRole(null);
        setBatches([]);
        return;
      }
      listed = (value.memberships ?? []).flatMap((row) => {
        if (!row.studioId || !isStudioRoleValue(row.role)) return [];
        return [{ studioId: row.studioId, name: row.name || "工作室", role: row.role }];
      });
      setMemberships(listed);
    } else if (membershipResult.status === 401) {
      setPhase("unauthenticated");
      setRole(null);
      return;
    } else {
      setPhase("error");
      setRole(null);
      setErrorMessage(membershipResult.body.error?.message ?? "成员关系加载失败");
      return;
    }

    if (syncResult.body.ok) {
      const sync = syncResult.body.value as { userEmail?: string | null };
      setEmail(sync.userEmail ?? null);
    }

    if (!activeResult.body.ok) {
      setRole(null);
      setStudioId(null);
      setStudioName(null);
      setBatches([]);
      if (activeResult.status === 401) {
        setPhase("unauthenticated");
        return;
      }
      if (activeResult.status === 403) {
        setPhase("forbidden");
        setErrorMessage(activeResult.body.error?.message ?? "权限不足");
        return;
      }
      setPhase("pick");
      setErrorMessage(activeResult.body.error?.message ?? "请先选择工作室");
      return;
    }

    const active = activeResult.body.value as { studioId?: string; role?: string };
    if (!active.studioId || !isStudioRoleValue(active.role)) {
      setPhase("forbidden");
      setRole(null);
      setErrorMessage("角色未知，已停止显示业务数据");
      return;
    }
    setStudioId(active.studioId);
    setRole(active.role);
    const named = listed.find((item) => item.studioId === active.studioId);
    setStudioName(named?.name ?? "当前工作室");
    try {
      const { body } = await getJson("/api/studio/membership");
      if (version !== contextVersion.current) return;
      if (!body.ok) {
        setEntitlement(null);
      } else {
        const membership = body.value as { studioId?: string; capabilities?: Record<TabletCapability, boolean> };
        setEntitlement(membership.studioId === active.studioId && membership.capabilities
          ? { studioId: active.studioId, capabilities: membership.capabilities }
          : null);
      }
    } catch {
      if (version !== contextVersion.current) return;
      setEntitlement(null);
    }
    await loadBatches(active.studioId, version);
  }, [loadBatches]);

  const refresh = useCallback(async () => {
    if (switching.current) return;
    const version = ++contextVersion.current;
    if (phaseRef.current !== "ready") {
      setPhase("loading");
      setErrorMessage(null);
    }
    try {
      await loadContext(version);
    } catch {
      if (version !== contextVersion.current) return;
      setPhase("error");
      setErrorMessage("网络断开或服务无响应");
    }
  }, [loadContext]);

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (phase !== "unauthenticated" && phase !== "forbidden" && phase !== "pick") return;
    void clearTabletStaticCaches();
  }, [phase]);

  useEffect(() => {
    if (phase !== "ready" || !studioId) return;
    const timer = window.setInterval(() => {
      if (switching.current) return;
      setNowMs(Date.now());
      void loadBatches(studioId, contextVersion.current, true);
    }, TABLET_POLL_MS);
    return () => window.clearInterval(timer);
  }, [phase, studioId, loadBatches]);

  const setScene = useCallback((next: TabletScene) => {
    setSceneState(next);
    try {
      sessionStorage.setItem("tablet-scene", next);
    } catch {
      /* 无本地存储时只保留本次选择 */
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const stored = sessionStorage.getItem("tablet-scene");
        if (isTabletScene(stored)) {
          setSceneState(stored);
          return;
        }
      } catch {
        /* 读取失败时用角色默认场景 */
      }
      if (role) setSceneState(defaultTabletScene(role));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [role]);

  const switchStudio = useCallback(async (nextStudioId: string) => {
    if (switching.current || nextStudioId === studioId) return;
    switching.current = true;
    contextVersion.current += 1;
    setPhase("loading");
    setRole(null);
    setStudioId(null);
    setStudioName(null);
    setEntitlement(null);
    setBatches([]);
    setLastSuccessAt(null);
    setLastDataAt(null);
    setErrorMessage(null);
    try {
      await clearTabletStaticCaches();
      const response = await fetch("/api/studio/active", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ studioId: nextStudioId }),
      });
      const body = (await response.json().catch(() => ({ ok: false }))) as JsonResult;
      if (!response.ok || !body.ok) {
        throw new Error(body.ok ? "切换失败" : body.error?.message ?? "切换失败");
      }
      // A navigation rebuilds server props and releases peripheral connections.
      window.location.assign("/tablet/home");
    } catch (error) {
      switching.current = false;
      setPhase("error");
      setErrorMessage(error instanceof Error ? error.message : "切换失败");
    }
  }, [studioId]);

  const stale = isStaleSnapshot(lastSuccessAt, nowMs);
  const value = useMemo<SessionValue>(
    () => ({
      phase,
      role,
      email,
      studioId,
      studioName,
      memberships,
      batches,
      online,
      canUse,
      lastSuccessAt,
      lastDataAt,
      stale,
      errorMessage,
      scene,
      setScene,
      switchStudio,
      refresh,
    }),
    [
      phase,
      role,
      email,
      studioId,
      studioName,
      memberships,
      batches,
      online,
      canUse,
      lastSuccessAt,
      lastDataAt,
      stale,
      errorMessage,
      scene,
      setScene,
      switchStudio,
      refresh,
    ],
  );

  return (
    <TabletSessionContext.Provider value={value}>{children}</TabletSessionContext.Provider>
  );
}

export function useTabletSession() {
  const value = useContext(TabletSessionContext);
  if (!value) throw new Error("TabletSession 缺失");
  return value;
}

function TabletChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const session = useTabletSession();
  const links = tabletNav(session.scene, session.role);
  return (
    <div className="tablet-shell min-h-dvh bg-background text-foreground">
      <header className="tablet-topbar">
        <div className="tablet-brand">
          <span className="tablet-brand-mark">3B</span>
          <p className="tablet-brand-name">三兄弟咖啡</p>
        </div>
        <div className="tablet-scene" role="group" aria-label="工作场景">
          <button
            type="button"
            className={session.scene === "roast" ? "is-active" : ""}
            aria-pressed={session.scene === "roast"}
            onClick={() => session.setScene("roast")}
          >
            烘焙师
          </button>
          <button
            type="button"
            className={session.scene === "floor" ? "is-active" : ""}
            aria-pressed={session.scene === "floor"}
            onClick={() => session.setScene("floor")}
          >
            店员
          </button>
          {canOpenAdmin(session.role) ? (
            <button
              type="button"
              className={session.scene === "admin" ? "is-active" : ""}
              aria-pressed={session.scene === "admin"}
              onClick={() => session.setScene("admin")}
            >
              管理
            </button>
          ) : null}
        </div>
        <div className="tablet-topbar-meta">
          {session.phase === "ready" && session.memberships.length > 1 ? (
            <label className="flex items-center gap-2 text-sm">
              <span>工作室</span>
              <select
                className="min-h-11 min-w-28 rounded-lg border border-border bg-bg-elevated px-2"
                value={session.studioId ?? ""}
                onChange={(event) => void session.switchStudio(event.target.value)}
              >
                {session.memberships.map((member) => (
                  <option key={member.studioId} value={member.studioId}>{member.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          <TabletPwaStatus />
        </div>
      </header>
      <div className="tablet-body">
        <nav className="tablet-nav" aria-label="平板导航">
          {links.map((link) => {
            const active =
              link.href === "/tablet/home"
                ? pathname === "/tablet" || pathname === "/tablet/" || pathname === "/tablet/home"
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn("tablet-nav-link", active ? "is-active" : "")}
                aria-current={active ? "page" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <main className="tablet-main">{children}</main>
      </div>
    </div>
  );
}

export function TabletFrame({ children }: { children: React.ReactNode }) {
  return (
    <TabletSessionProvider>
      <TabletChrome>{children}</TabletChrome>
    </TabletSessionProvider>
  );
}

export function TabletGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const session = useTabletSession();
  const connection =
    session.phase === "unconfigured"
      ? "未连接云端"
      : session.phase === "loading"
        ? "正在确认"
        : session.online
          ? "在线"
          : "网络断开";
  const connectionTone =
    session.phase === "unconfigured" || !session.online
      ? "hold"
      : session.phase === "loading"
        ? "neutral"
        : "pass";
  const workspace =
    session.phase === "unconfigured"
      ? "未连接"
      : session.studioName ?? "未选择";
  const identity =
    session.phase === "unauthenticated"
      ? "未登录"
      : session.email ?? "未知";
  const role =
    session.role ? ROLE_LABEL[session.role] : "未知";

  return (
    <div className="flex flex-col gap-[var(--tablet-gap)]">
      <TabletStatusBoard
        workspace={workspace}
        identity={identity}
        role={role}
        connection={connection}
        connectionTone={connectionTone}
        lastSuccessAt={session.lastSuccessAt}
        lastDataAt={session.lastDataAt}
        stale={session.stale && session.phase === "ready"}
      />
      {session.phase === "loading" ? <TabletSkeleton /> : null}
      {session.phase === "unconfigured" ? (
        <TabletAlert
          tone="info"
          title="未连接云端"
          body="还没有云端会话。连接并登录后才能查看这个工作室的生产和库存。"
        />
      ) : null}
      {session.phase === "unauthenticated" ? (
        <section className="flex flex-col gap-3">
          <TabletAlert tone="warning" title="未登录" body="请先登录后再使用工作台。" />
          <Link
            href={loginHref(pathname || "/tablet/home")}
            className="flex min-h-11 items-center justify-center rounded-lg bg-primary text-primary-foreground"
          >
            去登录
          </Link>
        </section>
      ) : null}
      {session.phase === "error" ? (
        <section className="flex flex-col gap-3">
          <TabletAlert
            tone="danger"
            title="暂时读不到数据"
            body={session.errorMessage ?? "读取失败。没有改看其他工作室。"}
          />
          <button
            type="button"
            className="min-h-11 rounded-lg border border-border bg-bg-elevated"
            onClick={() => void session.refresh()}
          >
            重新读取
          </button>
        </section>
      ) : null}
      {session.phase === "forbidden" ? (
        <TabletAlert
          tone="danger"
          title="不能查看"
          body={session.errorMessage ?? "角色无法确认，已停止显示批次和库存。"}
        />
      ) : null}
      {session.phase === "pick" ? (
        <section className="flex flex-col gap-3">
          <TabletAlert
            tone="info"
            title="请选择工作室"
            body={session.errorMessage ?? "选择后才能查看这个工作室的批次和库存。"}
          />
          {session.memberships.length === 0 ? (
            <TabletAlert tone="info" title="没有工作室" body="这个账号还没有可进入的工作室。" />
          ) : (
            <ul className="border border-border bg-bg-elevated">
              {session.memberships.map((item) => (
                <li key={item.studioId} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between px-3 text-left"
                    onClick={() => void session.switchStudio(item.studioId)}
                  >
                    <span>{item.name}</span>
                    <TabletRole role={item.role} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      {session.phase === "ready" ? (
        <>
          {!session.online ? (
            <TabletAlert
              tone="warning"
              title="网络断开"
              body="当前没有网络。已显示的内容不是最新，未确认的写入不会记成成功。"
            />
          ) : null}
          {session.stale ? (
            <TabletAlert
              tone="warning"
              title="数据过期"
              body="已经有一会儿没有成功刷新。下面的数字是上次读到的内容。"
            />
          ) : null}
          {session.errorMessage ? (
            <section className="flex flex-col gap-3">
              <TabletAlert tone="warning" title="这次刷新没有成功" body={session.errorMessage} />
              <button
                type="button"
                className="min-h-11 rounded-lg border border-border bg-bg-elevated"
                onClick={() => void session.refresh()}
              >
                重新读取
              </button>
            </section>
          ) : null}
          {children}
        </>
      ) : null}
    </div>
  );
}
