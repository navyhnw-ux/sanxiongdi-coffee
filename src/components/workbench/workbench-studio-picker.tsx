"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { identityRequest } from "@/lib/identity-client";
import { Button } from "@/components/ui/button";

type Membership = { studioId: string; name: string };
type Result<T> = { ok: true; value: T } | { ok: false; error: { message: string } };

export function WorkbenchStudioPicker({ autoSelect = true }: { autoSelect?: boolean }) {
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const requestInFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadMemberships() {
      try {
        const response = await fetch("/api/studio/memberships", { signal: controller.signal, cache: "no-store" });
        const body: Result<{ memberships: Membership[] }> = await response.json();
        if (controller.signal.aborted) return;
        if (response.ok && body.ok) {
          let context: { defaultStudioId: string | null; studioState: string } | null = null;
          if (autoSelect) {
            try {
              context = await identityRequest<{ defaultStudioId: string | null; studioState: string }>();
            } catch (cause) {
              if (controller.signal.aborted) return;
              setError(cause instanceof Error ? cause.message : "无法读取工作室状态，请重试。");
            }
          }
          if (controller.signal.aborted) return;
          setMemberships(body.value.memberships);
          if (context?.studioState === "no_membership" || (context?.studioState === "membership_revoked" && body.value.memberships.length === 0)) {
            window.location.assign(new URL("/settings/account", window.location.origin));
            return;
          }
          if (context?.studioState === "membership_revoked") {
            setError("之前选择的工作室已不可用，请重新选择。");
            return;
          }
          const onlyStudio = body.value.memberships.length === 1 ? body.value.memberships[0] : null;
          if (context && onlyStudio) await selectStudio(onlyStudio.studioId);
          if (autoSelect && body.value.memberships.length > 1) {
            const preferred = body.value.memberships.find((studio) => studio.studioId === context?.defaultStudioId);
            if (!controller.signal.aborted && preferred) await selectStudio(preferred.studioId);
          }
        } else {
          setError(body.ok ? "暂时无法读取工作室。" : body.error.message);
        }
      } catch {
        if (!controller.signal.aborted) setError("暂时无法读取工作室，请刷新后重试。");
      }
    }

    void loadMemberships();
    return () => controller.abort();
  }, [autoSelect]);

  async function selectStudio(studioId: string) {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setSelecting(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/active", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ studioId }),
      });
      const body: Result<unknown> = await response.json();
      if (!response.ok || !body.ok) {
        setError(body.ok ? "暂时无法切换工作室。" : body.error.message);
        return;
      }

      // Confirm the browser stored the cookie before navigating, to avoid a reload loop.
      const active = await fetch("/api/studio/active", { cache: "no-store" });
      const verified: Result<{ studioId: string }> = await active.json();
      if (!active.ok || !verified.ok || verified.value.studioId !== studioId) {
        setError("工作室选择未保存。请确认浏览器允许本站 Cookie 后重试。");
        return;
      }
      window.location.assign(new URL("/", window.location.origin));
    } catch {
      setError("暂时无法切换工作室，请重试。");
    } finally {
      requestInFlight.current = false;
      setSelecting(false);
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-lg flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold">{memberships?.length === 0 ? "欢迎使用三兄弟咖啡 OS" : "选择工作室"}</h1>
      {error && <p role="alert">{error} <button className="underline" onClick={() => window.location.reload()}>重试</button></p>}
      {memberships === null && !error && <p role="status">正在读取工作室…</p>}
      {selecting && <p role="status">正在进入工作室…</p>}
      {memberships?.length === 0 && (
        <>
          <p>你已登录。此账号还没有可进入的工作室。</p>
          <Link href="/settings/account#studio-applications" className="underline">申请工作室或查看审核进度</Link>
          <p>如果已收到邀请，请从邀请链接继续。</p>
        </>
      )}
      {memberships && memberships.length > 0 && (
        <ul className="flex flex-col gap-2">
          {memberships.map(({ studioId, name }) => (
            <li key={studioId}>
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start"
                disabled={selecting}
                onClick={() => void selectStudio(studioId)}
              >
                {name}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
