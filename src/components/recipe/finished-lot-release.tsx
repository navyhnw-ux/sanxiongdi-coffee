"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStudioMembership } from "@/components/layout/studio-membership-context";
import { Button } from "@/components/ui/button";
import { useStudioAccess } from "@/lib/use-studio-access";

export function FinishedLotRelease({ id, pendingBags }: { id: string; pendingBags: number }) {
  const router = useRouter();
  const { state } = useStudioMembership();
  const { canWrite } = useStudioAccess();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function release() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/finished-lots/${encodeURIComponent(id)}/release`, {
        method: "POST",
        headers: state.kind === "ready" ? { "x-expected-studio-id": state.membership.studioId } : undefined,
      });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error?.message ?? "成品放行失败。");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "成品放行失败。");
    } finally {
      setBusy(false);
    }
  }

  if (!canWrite || pendingBags <= 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" disabled={busy} onClick={() => void release()}>
        {busy ? "正在放行…" : `质检放行 ${pendingBags} 袋`}
      </Button>
      {error ? <p role="alert" className="text-sm text-status-hold">{error}</p> : null}
    </div>
  );
}
