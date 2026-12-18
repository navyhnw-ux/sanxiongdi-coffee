"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { identityRequest } from "@/lib/identity-client";
import { requestPrivateApi } from "@/lib/private-api-client";

type Row = Record<string, string | number | null>;
const LABELS: Record<string, string> = {
  email: "邮箱", name: "工作室", role: "角色", status: "状态", user_id: "用户 ID",
  actor_id: "操作者", action: "操作", entity_id: "目标", studio_id: "工作室 ID",
  created_at: "创建时间", archived_at: "归档时间", banned_until: "停用至",
  email_confirmed_at: "邮箱验证时间", expires_at: "到期时间", accepted_at: "接受时间",
  declined_at: "拒绝时间", revoked_at: "撤销时间", users: "用户", studios: "工作室",
  archived: "已归档工作室", activeMembers: "有效成员", lifecycle: "工作室状态",
};

const ACTION_LABELS: Record<string, string> = {
  enable: "启用账号", disable: "停用账号", revoke_sessions: "撤销所有会话",
  suspend: "暂停工作室", resume: "恢复经营", studio_archive: "归档工作室", studio_restore: "恢复工作室", member_remove: "移除成员", invite_revoke: "撤销邀请",
};

const LIFECYCLE_LABELS: Record<string, string> = {
  active: "正常经营", suspended: "已暂停", archived: "已归档",
};

export default function PlatformPage() {
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [operation, setOperation] = useState("overview");
  const [rows, setRows] = useState<Row[]>([]);
  const [offset, setOffset] = useState(0);
  const [studio, setStudio] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ id: string; operation: string; label: string } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await identityRequest<{ platformAdmin: boolean }>();
        if (!active) return;
        if (!result.platformAdmin) throw new Error("当前账号没有平台管理权限。");
        setAllowed(true);
        const data = await identityRequest<Row | Row[]>({ action: `platform.${operation}`,
          id: ["members", "invites"].includes(operation) ? studio : null, offset });
        if (active) setRows(Array.isArray(data) ? data : [data]);
      } catch (cause) {
        if (active) { setRows([]); setError(cause instanceof Error ? cause.message : "读取失败。"); }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [operation, studio, offset, retry]);

  function navigate(next: string, id: string | null = null, nextOffset = 0) {
    setLoading(true);
    setError("");
    setMessage("");
    setRows([]);
    setOperation(next);
    setStudio(id);
    setOffset(nextOffset);
    setRetry((count) => count + 1);
  }

  async function changeAccount() {
    if (!confirmation) return;
    setLoading(true);
    setError("");
    try {
      if (confirmation.operation === "suspend" || confirmation.operation === "resume") {
        await requestPrivateApi("/api/platform/applications", { action: confirmation.operation, id: confirmation.id });
      } else {
        await identityRequest({ action: `platform.${confirmation.operation}`, id: confirmation.id });
      }
      setConfirmation(null);
      navigate(operation, studio, offset);
      setMessage("操作已完成并记入审计。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "更新失败。");
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-4 p-4 md:p-8">
      <h1 className="text-2xl font-semibold">平台管理</h1>
      <Link className="underline" href="/settings/account">返回个人中心</Link>
      {error && <p role="alert">{error} <button className="underline" onClick={() => navigate(operation, studio, offset)}>重试</button></p>}
      {message && <p role="status">{message}</p>}
      {loading && <p role="status">正在处理…</p>}
      {allowed && <>
        <nav className="flex flex-wrap gap-2" aria-label="平台管理模块">
          <Link className={buttonVariants({ variant: "outline" })} href="/platform/applications">入驻审核</Link>
          <Link className={buttonVariants({ variant: "outline" })} href="/platform/membership">套餐与授权</Link>
          <Link className={buttonVariants({ variant: "outline" })} href="/platform/billing">账单与支付状态</Link>
          {Object.entries({ overview: "概览", users: "用户", studios: "工作室", audit: "审计" }).map(([key, label]) => (
            <Button key={key} disabled={loading} variant={key === operation ? "default" : "outline"} onClick={() => navigate(key)}>{label}</Button>
          ))}
        </nav>
        {confirmation && <section className="grid gap-3 border bg-bg-elevated p-4" aria-label="确认账号操作">
          <p>确认对 {confirmation.label} 执行{ACTION_LABELS[confirmation.operation]}？</p>
          <div className="flex gap-2"><Button disabled={loading} onClick={() => void changeAccount()}>确认</Button>
            <Button variant="outline" onClick={() => setConfirmation(null)}>取消</Button></div>
        </section>}
        {!loading && !error && rows.length === 0 && <p>暂无记录。</p>}
        {rows.map((row, index) => <section key={String(row.id ?? index)} className="grid gap-3 border bg-bg-elevated p-4">
          <dl className="grid gap-2 sm:grid-cols-2">
            {Object.entries(row).filter(([key]) => key !== "id").map(([key, value]) => (
              <div key={key} className="min-w-0 break-words"><dt className="text-sm text-text-secondary">{LABELS[key] ?? key}</dt><dd>{key === "lifecycle" && typeof value === "string" ? LIFECYCLE_LABELS[value] ?? value : value ?? "—"}</dd></div>
            ))}
          </dl>
          {operation === "studios" && typeof row.id === "string" && <div className="flex flex-wrap gap-2">
            <Link className={buttonVariants({ variant: "outline" })} href={`/platform/membership?studioId=${row.id}`}>管理套餐授权</Link>
            <Button variant="outline" onClick={() => navigate("members", String(row.id))}>查看成员</Button>
            <Button variant="outline" onClick={() => navigate("invites", String(row.id))}>查看邀请</Button>
            {(row.lifecycle === "active" || row.lifecycle === "suspended") && <Button variant="outline"
              onClick={() => setConfirmation({ id: String(row.id), operation: row.lifecycle === "suspended" ? "resume" : "suspend", label: String(row.name ?? row.id) })}>
              {row.lifecycle === "suspended" ? "恢复经营" : "暂停工作室"}
            </Button>}
            {row.lifecycle !== "suspended" && <Button variant="outline" onClick={() => setConfirmation({ id: String(row.id), operation: row.archived_at ? "studio_restore" : "studio_archive", label: String(row.name ?? row.id) })}>
              {row.archived_at ? "恢复工作室" : "归档工作室"}
            </Button>}
          </div>}
          {operation === "members" && row.role !== "owner" && row.status === "active" && (
            <Button variant="outline" onClick={() => setConfirmation({ id: String(row.id), operation: "member_remove", label: String(row.user_id) })}>移除成员</Button>
          )}
          {operation === "invites" && !row.accepted_at && !row.revoked_at && !row.declined_at && (
            <Button variant="outline" onClick={() => setConfirmation({ id: String(row.id), operation: "invite_revoke", label: String(row.email) })}>撤销邀请</Button>
          )}
          {operation === "users" && typeof row.id === "string" && <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setConfirmation({ id: String(row.id), operation: row.banned_until ? "enable" : "disable", label: String(row.email ?? row.id) })}>
              {row.banned_until ? "启用账号" : "停用账号"}
            </Button>
            <Button variant="outline" onClick={() => setConfirmation({ id: String(row.id), operation: "revoke_sessions", label: String(row.email ?? row.id) })}>撤销所有会话</Button>
          </div>}
        </section>)}
        <div className="flex gap-2">
          {offset > 0 && <Button variant="outline" onClick={() => navigate(operation, studio, offset - 50)}>上一页</Button>}
          {rows.length === 50 && <Button variant="outline" onClick={() => navigate(operation, studio, offset + 50)}>下一页</Button>}
        </div>
      </>}
    </div>
  );
}
