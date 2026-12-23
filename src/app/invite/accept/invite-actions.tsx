"use client";

import { useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { inviteLoginHref, leaveInvitationAccount } from "@/lib/login-flow";
import { cn } from "@/lib/utils";

export function InviteActions({ token, email }: { token: string; email: string | null }) {
  const locked = useRef(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [wrong, setWrong] = useState(false);
  const [expired, setExpired] = useState(false);
  const signedIn = Boolean(email && !expired);
  const primary = cn(buttonVariants({ size: "lg" }), "min-h-11 w-full");
  const secondary = cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11 w-full");

  async function run(label: string, task: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setError("");
    setBusy(label);
    try {
      await task();
    } catch {
      setError("操作未完成，请检查网络后重试。原邀请链接仍可用于重试。");
    } finally {
      locked.current = false;
      setBusy("");
    }
  }

  function enter(mode: "register" | "password") {
    void run("正在打开账号页面…", async () => {
      if (signedIn) {
        try {
          await leaveInvitationAccount();
        } catch {
          setError("暂时无法退出当前账号。请重试，或在无痕窗口打开原邀请链接。");
          return;
        }
      }
      window.location.replace(inviteLoginHref(token, mode));
    });
  }

  function respond(action: "accept" | "decline") {
    if (!signedIn || wrong) return;
    if (action === "decline" && !window.confirm("确定拒绝这份邀请？拒绝后需要重新邀请。")) return;
    void run(action === "accept" ? "正在加入工作室…" : "正在拒绝邀请…", async () => {
      const result = await fetch("/api/studio/invites/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        referrerPolicy: "origin",
        body: JSON.stringify({ token, action }),
      });
      const data = await result.json();
      if (!result.ok || !data.ok) {
        if (result.status === 401) setExpired(true);
        setWrong(data.error?.code === "EMAIL_MISMATCH");
        setError(data.error?.message ?? "邀请暂时无法处理，请稍后再试。");
        return;
      }
      if (action === "accept") {
        const active = await fetch("/api/studio/active", { cache: "no-store" });
        const context = await active.json();
        if (!active.ok || !context.ok || !data.value?.studioId || context.value?.studioId !== data.value.studioId) {
          setError("已加入工作室，但当前浏览器未保存工作室选择。请允许本站 Cookie 后重试。");
          return;
        }
      }
      window.location.replace(action === "accept" ? "/" : "/settings/account");
    });
  }

  return (
    <div className="grid gap-3 text-sm">
      {signedIn ? (
        <p className="break-all">当前账号 <strong>{email}</strong></p>
      ) : (
        <p>请用收到邀请的邮箱注册或登录。完成邮箱验证后，返回这里确认加入，无需申请新工作室。</p>
      )}
      {error && <p role="alert" className="text-status-hold">{error}</p>}
      {busy && <p role="status">{busy}</p>}
      {signedIn && !wrong && (
        <>
          <button className={primary} disabled={!!busy} onClick={() => respond("accept")}>接受邀请</button>
          <button className="min-h-11" disabled={!!busy} onClick={() => respond("decline")}>拒绝邀请</button>
        </>
      )}
      {signedIn && <p className="border-t pt-3 text-text-secondary">受邀邮箱与当前账号不同？选择下方操作会退出本机账号并保留邀请。</p>}
      <button className={signedIn && !wrong ? secondary : primary} disabled={!!busy} onClick={() => enter("register")}>
        {signedIn ? "切换账号并注册受邀邮箱" : "用受邀邮箱注册"}
      </button>
      <button className={secondary} disabled={!!busy} onClick={() => enter("password")}>
        {signedIn ? "切换账号并登录" : "已有账号，直接登录"}
      </button>
    </div>
  );
}
