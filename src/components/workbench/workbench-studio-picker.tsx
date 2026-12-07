"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type Membership = { studioId: string; name: string };
type Result<T> = { ok: true; value: T } | { ok: false; error: { message: string } };

export function WorkbenchStudioPicker() {
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadMemberships() {
      try {
        const response = await fetch("/api/studio/memberships", { signal: controller.signal });
        const body: Result<{ memberships: Membership[] }> = await response.json();
        if (body.ok) {
          setMemberships(body.value.memberships);
        } else {
          setError(body.error.message);
        }
      } catch {
        if (!controller.signal.aborted) setError("暂时无法读取工作室，请刷新后重试。");
      }
    }

    void loadMemberships();
    return () => controller.abort();
  }, []);

  async function selectStudio(studioId: string) {
    setSelecting(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/active", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ studioId }),
      });
      const body: Result<unknown> = await response.json();
      if (body.ok) {
        window.location.reload();
        return;
      }
      setError(body.error.message);
    } catch {
      setError("暂时无法切换工作室，请重试。");
    }
    setSelecting(false);
  }

  return (
    <section className="mx-auto flex w-full max-w-lg flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold">选择工作室</h1>
      {error && <p role="alert">{error}</p>}
      {memberships === null && !error && <p role="status">正在读取工作室…</p>}
      {memberships?.length === 0 && <p>此账号没有可进入的工作室。请联系工作室管理员。</p>}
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
