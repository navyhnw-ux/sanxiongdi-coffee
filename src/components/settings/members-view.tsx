"use client";

import { useCallback, useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusChip } from "@/components/ui/status-chip";
import { Toolbar } from "@/components/ui/toolbar";
import {
  demoInvites,
  demoMembers,
  type DemoInvite,
  type DemoMember,
} from "@/data/studio-demo";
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

export function MembersView() {
  const [members, setMembers] = useState<DemoMember[]>(demoMembers);
  const [invites, setInvites] = useState<DemoInvite[]>(demoInvites);
  const [studioName, setStudioName] = useState("工作室");
  const [role, setRole] = useState<StudioRole>("viewer");
  const [mode, setMode] = useState<"local" | "cloud" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<StudioRole>("roaster");
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [sheetMember, setSheetMember] = useState<DemoMember | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [mRes, iRes] = await Promise.all([
        fetch("/api/studio/members"),
        fetch("/api/studio/invites"),
      ]);
      const mJson = await mRes.json();
      const iJson = await iRes.json();
      if (!mJson.ok) {
        setError(mJson.error?.message ?? "无法加载成员");
        return;
      }
      setMembers(mJson.value.members);
      setStudioName(mJson.value.studio?.name ?? "工作室");
      setRole(mJson.value.studio?.role ?? "owner");
      setMode(mJson.value.mode);
      if (!iJson.ok) setError(iJson.error?.message ?? "无法加载邀请。");
      if (iJson.ok) {
        const list = (iJson.value.invites ?? []).map(
          (inv: {
            id: string;
            email: string;
            role: StudioRole;
            expires_at?: string;
            expiresAt?: string;
            link?: string;
            revoked?: boolean;
          }) => ({
            id: inv.id,
            email: inv.email,
            role: inv.role,
            expiresAt: inv.expiresAt ?? inv.expires_at ?? "",
            link: inv.link ?? "",
            revoked: Boolean(inv.revoked),
          }),
        );
        setInvites(list);
      }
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
        body: JSON.stringify({ email, role: inviteRole }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error?.message ?? "邀请失败");
        return;
      }
      setLastLink(json.value.link);
      setEmail("");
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
        body: JSON.stringify({ memberId, role: next }),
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

  async function removeMember(memberId: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/studio/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId, status: "removed" }),
      });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error?.message ?? "无法移除成员。");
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
      const response = await fetch(resend ? "/api/studio/invites" : `/api/studio/invites?id=${encodeURIComponent(id)}`,
        resend ? { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }
          : { method: "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error?.message ?? "邀请操作失败。");
      if (resend) {
        setLastLink(result.value.link);

      }
      await load();
      if (resend && result.value.delivery !== "sent") setError("邮件未发送，可复制新的邀请链接。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "邀请操作失败。");
    } finally {
      setBusy(false);
    }
  }

  const manage = canManageMembers(role);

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
                    label={m.status === "active" ? "在职" : m.status}
                    tone={m.status === "active" ? "pass" : "warn"}
                  />
                </td>
                <td className="px-3 font-num text-text-secondary">
                  {m.lastActiveAt ? formatTimeZh(m.lastActiveAt) : "—"}
                </td>
                <td className="px-3">
                  {manage && m.role !== "owner" ? (
                    <div className="flex gap-2">
                      <select
                        className="min-h-9 rounded-md border border-border bg-bg-elevated px-2 text-xs"
                        value={m.role}
                        disabled={busy}
                        onChange={(e) =>
                          void changeRole(m.id, e.target.value as StudioRole)
                        }
                      >
                        {(["manager", "roaster", "viewer"] as StudioRole[]).map(
                          (r) => (
                            <option key={r} value={r}>
                              {ROLE_LABEL[r]}
                            </option>
                          ),
                        )}
                      </select>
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
                  {manage && mode !== "local" ? (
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
              邮件发送未接入，生成后请复制链接自行分享。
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
                {INVITEABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </label>
            {lastLink ? (
              <div className="mt-3 rounded-md bg-status-pass-bg p-3 text-sm text-status-pass">
                <p>邀请链接已生成</p>
                <button
                  type="button"
                  className="mt-2 w-full break-all rounded-md border border-border bg-bg-elevated px-2 py-2 text-left text-xs text-foreground"
                  onClick={() => void navigator.clipboard.writeText(lastLink)}
                >
                  {lastLink}
                </button>
              </div>
            ) : null}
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
                onClick={() => void removeMember(confirmRemove)}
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
            {manage && sheetMember.role !== "owner" ? (
              <div className="mt-3 flex flex-col gap-2">
                {(["manager", "roaster", "viewer"] as StudioRole[]).map((r) => (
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
