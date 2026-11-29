"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  isStaleSnapshot,
  isStudioRoleValue,
  newestUpdatedAt,
  TABLET_POLL_MS,
} from "@/lib/tablet-follow";
import type { StudioRole } from "@/lib/studio-roles";
import { cn } from "@/lib/utils";
import { TabletNotice, TabletRole, TabletStatusLine } from "./tablet-states";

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

type SessionValue = {
  phase: Phase;
  role: StudioRole | null;
  email: string | null;
  studioId: string | null;
  studioName: string | null;
  memberships: TabletMembership[];
  batches: TabletBatch[];
  online: boolean;
  lastSuccessAt: string | null;
  lastDataAt: string | null;
  stale: boolean;
  errorMessage: string | null;
  switchStudio: (studioId: string) => Promise<void>;
  refresh: () => Promise<void>;
};

const TabletSessionContext = createContext<SessionValue | null>(null);

type JsonResult =
  | { ok: true; value: unknown }
  | { ok: false; error?: { code?: string; message?: string } };

async function getJson(url: string): Promise<{ status: number; body: JsonResult }> {
  const response = await fetch(url, { method: "GET", cache: "no-store" });
  const body = (await response.json()) as JsonResult;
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
  const [lastSuccessAt, setLastSuccessAt] = useState<string | null>(null);
  const [lastDataAt, setLastDataAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadBatches = useCallback(async (keepPrevious = false) => {
    let status = 0;
    let body: JsonResult;
    try {
      const result = await getJson("/api/roast-batches");
      status = result.status;
      body = result.body;
    } catch {
      if (!keepPrevious) {
        setPhase("error");
        setBatches([]);
      }
      setErrorMessage("网络断开或服务无响应");
      return;
    }
    if (!body.ok) {
      if (!keepPrevious) {
        if (status === 401) {
          setPhase("unauthenticated");
          setRole(null);
          setBatches([]);
          return;
        }
        if (status === 403 || status === 409) {
          setPhase(status === 403 ? "forbidden" : "pick");
          setRole(null);
          setBatches([]);
          setErrorMessage(body.error?.message ?? "无法读取批次");
          return;
        }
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
    setLastDataAt(newestUpdatedAt(rows.map((row) => row.updatedAt)) ?? successAt);
    setPhase("ready");
    setErrorMessage(null);
  }, []);

  const loadContext = useCallback(async () => {
    setErrorMessage(null);
    const [membershipResult, syncResult, activeResult] = await Promise.all([
      getJson("/api/studio/memberships"),
      getJson("/api/studio/sync"),
      getJson("/api/studio/active"),
    ]);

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
    await loadBatches();
  }, [loadBatches]);

  const refresh = useCallback(async () => {
    try {
      await loadContext();
    } catch {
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
    if (phase !== "ready") return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
      void loadBatches(true);
    }, TABLET_POLL_MS);
    return () => window.clearInterval(timer);
  }, [phase, loadBatches]);

  const switchStudio = useCallback(
    async (nextStudioId: string) => {
      setPhase("loading");
      const response = await fetch("/api/studio/active", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ studioId: nextStudioId }),
      });
      const body = (await response.json()) as JsonResult;
      if (!response.ok || !body.ok) {
        setPhase("error");
        setRole(null);
        setErrorMessage(body.ok ? "切换失败" : body.error?.message ?? "切换失败");
        return;
      }
      await refresh();
    },
    [refresh],
  );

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
      lastSuccessAt,
      lastDataAt,
      stale,
      errorMessage,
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
      lastSuccessAt,
      lastDataAt,
      stale,
      errorMessage,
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

const LINKS = [
  { href: "/tablet", label: "首页" },
  { href: "/tablet/batches", label: "批次" },
  { href: "/tablet/inventory", label: "库存" },
];

export function TabletFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <TabletSessionProvider>
      <div className="tablet-shell flex min-h-dvh flex-col bg-background text-foreground">
        <header className="border-b border-border px-[var(--tablet-pad)] py-4">
          <p className="text-xs text-text-tertiary">三兄弟咖啡 · 跟随</p>
          <h1 className="text-xl font-medium">焙烘师只读</h1>
        </header>
        <nav className="grid grid-cols-3 border-b border-border" aria-label="平板导航">
          {LINKS.map((link) => {
            const active =
              link.href === "/tablet"
                ? pathname === "/tablet"
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "flex min-h-11 items-center justify-center text-sm",
                  active ? "bg-bg-subtle font-medium" : "text-text-secondary",
                )}
                aria-current={active ? "page" : undefined}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <main className="flex flex-1 flex-col gap-[var(--tablet-gap)] px-[var(--tablet-pad)] py-[var(--tablet-pad)] pb-[var(--tablet-nav-h)]">
          {children}
        </main>
      </div>
    </TabletSessionProvider>
  );
}

export function TabletGate({ children }: { children: React.ReactNode }) {
  const session = useTabletSession();
  if (session.phase === "loading") {
    return <TabletNotice title="正在加载" body="正在确认工作室与角色，尚未显示业务数据。" />;
  }
  if (session.phase === "unconfigured") {
    return (
      <TabletNotice
        title="未连接云端"
        body="当前没有云端会话。跟随页不显示伪造的炉温。请配置并登录后再选择工作室。"
      />
    );
  }
  if (session.phase === "unauthenticated") {
    return (
      <section className="flex flex-col gap-3">
        <TabletNotice
          title="未登录"
          body="请先登录。未登录访问本页时，现有中间件会带到登录页并带上 next=/tablet。已经登录的人再打开登录页会被送回工作台首页，本页没有改这个行为。"
        />
        <Link
          href="/login?next=/tablet"
          className="flex min-h-11 items-center justify-center border border-border bg-bg-elevated"
        >
          去登录
        </Link>
      </section>
    );
  }
  if (session.phase === "error") {
    return (
      <TabletNotice
        title="服务端错误"
        body={session.errorMessage ?? "读取失败。没有改用其他工作室的数据。"}
        tone="danger"
      />
    );
  }
  if (session.phase === "forbidden") {
    return (
      <TabletNotice
        title="权限不足或角色未知"
        body={session.errorMessage ?? "已停止显示业务数据，也不会提供写入口。"}
        tone="danger"
      />
    );
  }
  if (session.phase === "pick") {
    return (
      <section className="flex flex-col gap-3">
        <TabletNotice
          title="请选择工作室"
          body={session.errorMessage ?? "没有有效的当前工作室。选择后由服务端复核成员关系。"}
        />
        {session.memberships.length === 0 ? (
          <TabletNotice title="没有可加入的工作室" body="当前账号没有有效成员关系。" />
        ) : (
          <ul className="flex flex-col gap-2">
            {session.memberships.map((item) => (
              <li key={item.studioId}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between border border-border bg-bg-elevated px-4 text-left"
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
    );
  }
  return (
    <div className="flex flex-col gap-[var(--tablet-gap)]">
      <section className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-xs text-text-tertiary">当前工作室</p>
          <p className="text-lg">{session.studioName}</p>
        </div>
        <p className="text-sm text-text-secondary">
          {session.email ?? "未取得邮箱"} · <TabletRole role={session.role} />
        </p>
      </section>
      {!session.online ? (
        <TabletNotice title="网络断开" body="浏览器报告离线。停止把已有数字当成当前炉温。" tone="warn" />
      ) : null}
      {session.stale ? (
        <TabletNotice
          title="数据过期"
          body="超过刷新周期仍没有新的成功响应。下面如果还有数字，只是上次成功读到的快照。"
          tone="warn"
        />
      ) : null}
      <TabletStatusLine
        online={session.online}
        lastSuccessAt={session.lastSuccessAt}
        lastDataAt={session.lastDataAt}
        stale={session.stale}
      />
      {children}
    </div>
  );
}
