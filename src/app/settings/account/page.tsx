"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { identityRequest } from "@/lib/identity-client";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

type Account = {
  email: string;
  defaultStudioId: string | null;
  activeStudioId: string | null;
  platformAdmin: boolean;
  archivedStudios: { id: string; name: string }[];
};
type Session = { id: string; created_at: string; user_agent: string | null; current: boolean };

export default function AccountPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const requestId = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      setAccount(await identityRequest<Account>());
      setSessions(await identityRequest<Session[]>({ action: "sessions" }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "暂时无法读取账号。");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "暂时无法执行操作。");
    } finally {
      setBusy(false);
    }
  }

  function createStudio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      requestId.current ??= crypto.randomUUID();
      await identityRequest({ action: "create", id: requestId.current, name: form.get("name") });
      window.location.assign(new URL("/", window.location.origin));
    });
  }

  function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    void run(async () => {
      const password = String(form.get("password") ?? "");
      if (password.length < 12 || password !== form.get("confirm")) throw new Error("请重复输入同一个至少 12 字符的新密码。");
      const supabase = createBrowserSupabaseClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password, current_password: String(form.get("current") ?? ""),
      });
      if (updateError) throw new Error("无法修改密码。请检查当前密码，或使用登录页的密码重置。");
      element.reset();
      setMessage("密码已更新。");
    });
  }

  return (
    <main className="mx-auto grid w-full max-w-3xl gap-6 p-4 md:p-8">
      <div><h1 className="text-2xl font-semibold">个人中心</h1>{account && <p>{account.email}</p>}</div>
      {error && <div role="alert">{error} <Button variant="outline" onClick={() => void run(load)}>重试</Button></div>}
      {message && <p role="status">{message}</p>}
      {!account && !error && <p role="status">正在读取账号…</p>}
      {account && (
        <>
          <section className="grid gap-3 border bg-bg-elevated p-4">
            <h2 className="font-semibold">工作室</h2>
            <div className="flex flex-wrap gap-4">
              <Link className="underline" href="/settings/studio/select">选择或切换工作室</Link>
              <Link className="underline" href="/welcome">查看入门与邀请说明</Link>
              {account.platformAdmin && <Link className="underline" href="/platform">平台管理</Link>}
            </div>
            {account.activeStudioId && account.activeStudioId !== account.defaultStudioId && (
              <Button type="button" variant="outline" disabled={busy} onClick={() => void run(async () => {
                await identityRequest({ action: "default", id: account.activeStudioId });
                await load();
                setMessage("默认工作室已保存。");
              })}>设为默认工作室</Button>
            )}
            <form onSubmit={createStudio} className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <label className="grid gap-1">新工作室名称
                <input name="name" required maxLength={80} className="min-h-11 rounded border bg-background px-2" />
              </label>
              <Button type="submit" className="self-end" disabled={busy}>创建工作室</Button>
            </form>
            {account.archivedStudios.length > 0 && <h3 className="font-medium">已归档工作室</h3>}
            {account.archivedStudios.map((studio) => (
              <div className="flex justify-between gap-2" key={studio.id}>{studio.name}
                <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
                  await identityRequest({ action: "restore", id: studio.id });
                  await load();
                  setMessage("工作室已恢复。");
                })}>恢复</Button>
              </div>
            ))}
          </section>
          <form onSubmit={changePassword} className="grid gap-3 border bg-bg-elevated p-4">
            <h2 className="font-semibold">修改密码</h2>
            <label className="grid gap-1">当前密码<input required name="current" type="password" autoComplete="current-password" className="min-h-11 rounded border bg-background px-2" /></label>
            <label className="grid gap-1">新密码<input required minLength={12} name="password" type="password" autoComplete="new-password" className="min-h-11 rounded border bg-background px-2" /></label>
            <label className="grid gap-1">确认新密码<input required minLength={12} name="confirm" type="password" autoComplete="new-password" className="min-h-11 rounded border bg-background px-2" /></label>
            <Button type="submit" disabled={busy}>保存密码</Button>
          </form>
          <section className="grid gap-3 border bg-bg-elevated p-4">
            <h2 className="font-semibold">会话及设备</h2>
            {sessions === null && !error && <p role="status">正在读取设备…</p>}
            {sessions?.length === 0 && <p>没有可显示的会话。</p>}
            {sessions?.map((session) => (
              <div key={session.id} className="grid gap-2 border-t pt-2 sm:grid-cols-[1fr_auto]">
                <div className="min-w-0 break-words text-sm">{session.user_agent ?? "未知设备"}<br />{new Date(session.created_at).toLocaleString("zh-CN")}{session.current && " · 当前会话"}</div>
                {!session.current && <Button variant="outline" disabled={busy} onClick={() => void run(async () => {
                  setSessions(await identityRequest<Session[]>({ action: "sessions", id: session.id }));
                  setMessage("该会话已撤销。");
                })}>撤销会话</Button>}
              </div>
            ))}
            <form action="/auth/logout" method="post"><Button type="submit" variant="outline">退出登录</Button></form>
          </section>
        </>
      )}
    </main>
  );
}
