"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { identityRequest } from "@/lib/identity-client";

type Studio = { id: string; role: string };
type Member = { id: string; name: string; status: string; role: string };

export function StudioLifecycle() {
  const [studio, setStudio] = useState<Studio | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [target, setTarget] = useState("");
  const [transferring, setTransferring] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/studio/members", { cache: "no-store", signal: controller.signal })
      .then((response) => response.json())
      .then((body) => {
        if (body.ok && body.value.mode === "cloud" && body.value.studio?.role === "owner") {
          setStudio(body.value.studio);
          setMembers(body.value.members.filter((member: Member) => member.status === "active" && member.role !== "owner"));
        }
      })
      .catch(() => { if (!controller.signal.aborted) setError("无法读取工作室管理权限。"); });
    return () => controller.abort();
  }, []);

  async function manage(event: FormEvent<HTMLFormElement>, action: "archive" | "transfer") {
    event.preventDefault();
    if (!studio) return;
    setError("");
    setBusy(true);
    try {
      await identityRequest({ action, id: studio.id, target: action === "transfer" ? target : null });
      window.location.assign(new URL("/settings/account", window.location.origin));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "操作未完成。");
      setBusy(false);
    }
  }

  return <>
    {error && <p role="alert">{error}</p>}
    {studio && <section className="grid gap-3 border bg-bg-elevated p-4">
      <h2 className="font-semibold">Owner 权限</h2>
      <form onSubmit={(event) => void manage(event, "transfer")} className="grid gap-2">
        <label className="grid gap-1">Owner 转移给
          <select value={target} onChange={(event) => { setTarget(event.target.value); setTransferring(false); }} required
            className="min-h-11 rounded border bg-background px-2">
            <option value="">请选择有效成员</option>
            {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </label>
        {transferring ? <>
          <p>转移后你的角色将变为 Manager。</p>
          <Button type="submit" disabled={busy}>确认转移</Button>
        </> : <Button type="button" variant="outline" disabled={!target || busy} onClick={() => setTransferring(true)}>转移 Owner</Button>}
      </form>
      <form onSubmit={(event) => void manage(event, "archive")} className="grid gap-2">
        {archiving ? <>
          <p>归档后成员将无法访问工作室业务数据。可从个人中心恢复工作室。</p>
          <Button type="submit" disabled={busy}>确认归档</Button>
        </> : <Button type="button" variant="outline" disabled={busy} onClick={() => setArchiving(true)}>归档工作室</Button>}
      </form>
    </section>}
  </>;
}
