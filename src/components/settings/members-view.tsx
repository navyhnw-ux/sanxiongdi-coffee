"use client";

import { useCallback, useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { Toolbar } from "@/components/ui/toolbar";
import type { DemoInvite, DemoMember } from "@/data/studio-demo";
import {
  INVITEABLE_ROLES,
  ROLE_BLURB,
  ROLE_LABEL,
  ROLE_RECIPE_NOTE,
  canManageMembers,
  type StudioRole,
} from "@/lib/studio-roles";
import { formatTimeZh } from "@/lib/format";
import { cn } from "@/lib/utils";

type Member = Omit<DemoMember, "status"> & { status: DemoMember["status"] | "suspended" };
const MEMBER_STATUS: Record<Member["status"], string> = {
  active: "在职", invited: "已邀请", suspended: "已暂停", removed: "已移除",
};

export function MembersView() {
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<DemoInvite[]>([]);
  const [studioId, setStudioId] = useState<string | null>(null);
  const [studioName, setStudioName] = useState("工作室");
  const [role, setRole] = useState<StudioRole>("viewer");
  const [mode, setMode] = useState<"local" | "cloud" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<StudioRole>("roaster");
  const [lastInvite, setLastInvite] = useState<{ link: string; delivery: string } | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [sheetMember, setSheetMember] = useState<Member | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch("/api/studio/members", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setMembers([]);
        setInvites([]);
        setStudioId(null);
        setError(result.error?.message ?? "无法加载成员");
        return;
      }
      const studio = result.value.studio;
      setMembers(result.value.members);
      setStudioId(studio?.id ?? null);
      setStudioName(studio?.name ?? "工作室");
      setRole(studio?.role ?? "viewer");
      setMode(result.value.mode);
      setInvites([]);
      if (!canManageMembers(studio?.role) || result.value.mode !== "cloud" || !studio?.id) return;
      const inviteResponse = await fetch(`/api/studio/invites?studioId=${encodeURIComponent(studio.id)}`, { cache: "no-store" });
      const invitesResult = await inviteResponse.json();
      if (!inviteResponse.ok || !invitesResult.ok) {
        setError(invitesResult.error?.message ?? "无法加载邀请。");
        return;
      }
      if (invitesResult.value.studioId !== studio.id) {
        setError("工作室已切换，请刷新页面后重试。");
        return;
      }
      setInvites((invitesResult.value.invites ?? []).filter(
        (invite: { accepted_at?: string; revoked_at?: string; declined_at?: string }) =>
          !invite.accepted_at && !invite.revoked_at && !invite.declined_at,
      ).map((invite: { id: string; email: string; role: StudioRole; expires_at: string }) => ({
        id: invite.id,
        email: invite.email,
        role: invite.role,
        expiresAt: invite.expires_at,
        link: "",
        revoked: false,
      })));
    } catch {
      setError("网络不可用");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function createInvite() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/studio/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studioId, email, role: inviteRole }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error?.message ?? "邀请失败");
        return;
      }
      setLastInvite({ link: json.value.link, delivery: json.value.delivery });
      setCopyStatus("");
      setEmail("");
      setInviteOpen(false);
      await load();
    } catch {
      setError("网络不可用");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(memberId: string, next: StudioRole) {
    setBusy(true);
    try {
      const response = await fetch("/api/studio/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studioId, memberId, role: next }),
      });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error?.message ?? "无法修改角色。");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "成员操作未完成。");
    } finally {
      setBusy(false);
      setSheetMember(null);
    }
  }

  async function changeStatus(memberId: string, status: "active" | "suspended" | "removed") {
    setBusy(true);
    try {
      const response = await fetch("/api/studio/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studioId, memberId, status }),
      });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error?.message ?? "无法修改成员状态。");
      setConfirmRemove(null);
      setSheetMember(null);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "成员操作未完成。");
    } finally {
      setBusy(false);
    }
  }

  async function updateInvite(id: string, resend: boolean) {
    setBusy(true);
    setError(null);
    try {
      const query = new URLSearchParams({ id, studioId: studioId ?? "" });
      const response = await fetch(resend ? "/api/studio/invites" : `/api/studio/invites?${query}`,
        resend ? { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, studioId }) }
          : { method: "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error?.message ?? "邀请操作失败。");
      if (resend) {
        setLastInvite({ link: result.value.link, delivery: result.value.delivery });
        setCopyStatus("");
      } else {
        setLastInvite(null);
      }
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "邀请操作失败。");
    } finally {
      setBusy(false);
    }
  }

  const manage = mode === "cloud" && Boolean(studioId) && canManageMembers(role);
  const availableRoles = INVITEABLE_ROLES.filter((candidate) => role === "owner" || candidate !== "manager");
  const canManage = (member: Member) => manage && member.role !== "owner" && (role === "owner" || member.role !== "manager");

  async function copyLastInvite() {
    if (!lastInvite) return;
    try {
      await navigator.clipboard.writeText(lastInvite.link);
      setCopyStatus("邀请链接已复制。");
    } catch {
      setCopyStatus("无法访问剪贴板，可从输入框中手动复制。");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar title="工作室成员" description={studioName}>
        {mode === "local" ? <DemoBadge /> : null}
        {manage ? (
          <button
            type="button"
            className={cn(
              buttonVariants({ size: "lg" }),
              "min-h-11 rounded-md bg-primary text-text-on-primary hover:bg-primary-hover",
            )}
            onClick={() => setInviteOpen(true)}
          >
            邀请成员
          </button>
        ) : null}
      </Toolbar>

      {error ? (
        <p
          className="rounded-md bg-status-hold-bg px-3 py-2.5 text-sm text-status-hold"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {lastInvite && <section aria-label="最新邀请链接" className="grid gap-2 border bg-bg-elevated p-3 text-sm">
        <p role="status">
          {lastInvite.delivery === "sent"
            ? "邮件服务已接收邀请。若对方未收到，请复制下方链接私发给对方。"
            : lastInvite.delivery === "unconfigured"
              ? "邀请已创建，邮件服务尚未配置。请复制链接私发给对方。"
              : "邀请已创建，未能确认邮件发送成功。请复制链接私发给对方。"}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="邀请链接" readOnly value={lastInvite.link} className="min-h-10 w-full max-w-lg rounded border bg-background px-2" />
          <button type="button" className={buttonVariants({ variant: "outline", size: "sm" })} onClick={() => void copyLastInvite()}>复制链接</button>
          <button type="button" className="underline" onClick={() => setLastInvite(null)}>关闭</button>
        </div>
        {copyStatus && <p role="status">{copyStatus}</p>}
      </section>}

      <aside
        className="border border-border bg-bg-elevated px-4 py-3 text-sm text-text-secondary"
        aria-label="角色说明"
      >
        <p className="font-semibold text-foreground">角色说明</p>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {(Object.keys(ROLE_LABEL) as StudioRole[]).map((r) => (
            <li key={r}>
              <span className="font-medium text-foreground">{ROLE_LABEL[r]}</span>
              <span className="text-text-tertiary"> — {ROLE_BLURB[r]}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-text-tertiary">{ROLE_RECIPE_NOTE}</p>
      </aside>

      {/* Desktop table */}
      <div className="hidden overflow-hidden border border-border md:block">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-bg-subtle text-left text-xs font-semibold text-text-secondary">
            <tr className="border-b border-border">
              <th className="h-9 px-3">姓名 / 邮箱</th>
              <th className="h-9 px-3">角色</th>
              <th className="h-9 px-3">状态</th>
              <th className="h-9 px-3">最近活跃</th>
              <th className="h-9 px-3">操作</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} className="h-10 border-b border-border last:border-0">
                <td className="px-3">
                  <p className="font-medium text-foreground">{m.name}</p>
                  <p className="text-xs text-text-tertiary">{m.email || "—"}</p>
                </td>
                <td className="px-3">
                  <StatusChip label={ROLE_LABEL[m.role]} tone="neutral" />
                </td>
                <td className="px-3">
                  <StatusChip
                    label={MEMBER_STATUS[m.status]}
                    tone={m.status === "active" ? "pass" : "warn"}
                  />
                </td>
                <td className="px-3 font-num text-text-secondary">
                  {m.lastActiveAt ? formatTimeZh(m.lastActiveAt) : "—"}
                </td>
                <td className="px-3">
                  {canManage(m) ? (
                    <div className="flex gap-2">
                      <select
                        className="min-h-9 rounded-md border border-border bg-bg-elevated px-2 text-xs"
                        value={m.role}
                        disabled={busy}
                        onChange={(e) =>
                          void changeRole(m.id, e.target.value as StudioRole)
                        }
                      >
                        {availableRoles.map(
                          (r) => (
                            <option key={r} value={r}>
                              {ROLE_LABEL[r]}
                            </option>
                          ),
                        )}
                      </select>
                      {(m.status === "active" || m.status === "suspended") && <button type="button" disabled={busy}
                        className="text-xs hover:underline"
                        onClick={() => void changeStatus(m.id, m.status === "suspended" ? "active" : "suspended")}>
                        {m.status === "suspended" ? "恢复" : "暂停"}
                      </button>}
                      <button
                        type="button"
                        className="text-xs text-status-hold hover:underline"
                        onClick={() => setConfirmRemove(m.id)}
                      >
                        移除
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-text-tertiary">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked */}
      <ul className="divide-y divide-border border border-border md:hidden">
        {members.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              className="flex min-h-[52px] w-full items-center gap-3 px-3 py-3 text-left"
              onClick={() => setSheetMember(m)}
            >
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-foreground">{m.name}</p>
                <p className="truncate text-sm text-text-secondary">
                  {m.email || "—"}
                </p>
              </div>
              <StatusChip label={ROLE_LABEL[m.role]} tone="neutral" />
            </button>
          </li>
        ))}
      </ul>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-foreground">待接受邀请</h2>
        {manage && invites.length > 0 && (
          <p className="text-sm text-text-secondary">重新发送会生成新链接，旧链接随即失效。</p>
        )}
        {invites.length === 0 ? (
          <EmptyState title="暂无待处理邀请" />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {invites.map((inv) => (
              <li
                key={inv.id}
                className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">{inv.email}</p>
                  <p className="text-xs text-text-tertiary">
                    {ROLE_LABEL[inv.role]} · 过期 {inv.expiresAt.slice(0, 10)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {inv.link ? (
                    <button
                      type="button"
                      className={cn(
                        buttonVariants({ variant: "outline", size: "sm" }),
                        "min-h-10 rounded-md",
                      )}
                      onClick={() => void navigator.clipboard.writeText(inv.link)}
                    >
                      复制链接
                    </button>
                  ) : null}
                  {manage ? (
                    <button type="button" disabled={busy} className="min-h-10 px-2 text-sm"
                      onClick={() => void updateInvite(inv.id, true)}>重新发送</button>
                  ) : null}
                  {manage ? (
                    <button
                      type="button"
                      className="min-h-10 px-2 text-sm text-status-hold"
                      disabled={busy}
                      onClick={() => void updateInvite(inv.id, false)}
                    >
                      撤销
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {inviteOpen ? (
        <div
          className="fixed inset-0 z-40 flex flex-col justify-end bg-foreground/30 md:items-center md:justify-center"
          role="presentation"
          onClick={() => setInviteOpen(false)}
        >
          <div
            role="dialog"
            aria-modal
            aria-label="邀请成员"
            className="max-h-[80dvh] w-full overflow-y-auto rounded-t-lg border border-border bg-bg-elevated p-5 shadow-lg md:max-w-md md:rounded-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-foreground">邀请成员</h3>
            <p className="mt-1 text-xs text-text-tertiary">
              创建后可复制链接。请对方用受邀邮箱注册或登录，再打开链接。
            </p>
            <label className="mt-4 flex flex-col gap-1.5 text-sm font-semibold">
              邮箱
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-11 rounded-md border border-border-strong px-3"
              />
            </label>
            <label className="mt-3 flex flex-col gap-1.5 text-sm font-semibold">
              角色
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as StudioRole)}
                className="min-h-11 rounded-md border border-border px-3"
              >
                {availableRoles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "min-h-11 flex-1 rounded-md",
                )}
                disabled={busy}
                onClick={() => void createInvite()}
              >
                {busy ? "生成中…" : "生成邀请链接"}
              </button>
              <button
                type="button"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "min-h-11 rounded-md",
                )}
                onClick={() => setInviteOpen(false)}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmRemove ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-foreground/30 p-4">
          <div className="w-full max-w-sm rounded-lg border border-border bg-bg-elevated p-5 shadow-lg">
            <p className="text-sm text-foreground">确认移除该成员？</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "min-h-11 flex-1 rounded-md bg-status-hold text-text-on-primary",
                )}
                disabled={busy}
                onClick={() => void changeStatus(confirmRemove, "removed")}
              >
                移除
              </button>
              <button
                type="button"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "min-h-11 flex-1 rounded-md",
                )}
                onClick={() => setConfirmRemove(null)}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {sheetMember ? (
        <div
          className="fixed inset-0 z-40 flex flex-col justify-end bg-foreground/30 md:hidden"
          onClick={() => setSheetMember(null)}
        >
          <div
            className="rounded-t-lg border border-border bg-bg-elevated p-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="font-semibold text-foreground">{sheetMember.name}</p>
            <p className="text-sm text-text-secondary">{sheetMember.email}</p>
            {canManage(sheetMember) ? (
              <div className="mt-3 flex flex-col gap-2">
                {(sheetMember.status === "active" || sheetMember.status === "suspended") && <button type="button" disabled={busy}
                  className="min-h-11 rounded-md border border-border px-3 text-left text-sm"
                  onClick={() => void changeStatus(sheetMember.id, sheetMember.status === "suspended" ? "active" : "suspended")}>
                  {sheetMember.status === "suspended" ? "恢复成员" : "暂停成员"}
                </button>}
                {availableRoles.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="min-h-11 rounded-md border border-border px-3 text-left text-sm"
                    onClick={() => void changeRole(sheetMember.id, r)}
                  >
                    设为 {ROLE_LABEL[r]}
                  </button>
                ))}
                <button
                  type="button"
                  className="min-h-11 rounded-md bg-status-hold-bg text-sm text-status-hold"
                  onClick={() => setConfirmRemove(sheetMember.id)}
                >
                  移除成员
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
