"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { APPLICATION_STATUS_LABEL, type StudioApplication } from "@/lib/studio-application";
import { requestPrivateApi } from "@/lib/private-api-client";

const APPLICATIONS = "/api/studio/applications";
const FIELD = "min-h-11 rounded border bg-background px-2";

export function StudioApplications() {
  const [applications, setApplications] = useState<StudioApplication[] | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const attempt = useRef<{ id: string; name: string; details: string } | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void requestPrivateApi<{ applications: StudioApplication[] }>(APPLICATIONS, undefined, controller.signal)
      .then(({ applications }) => {
        if (!controller.signal.aborted) setApplications(applications);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "暂时无法读取入驻进度。");
      });
    return () => controller.abort();
  }, [reload]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;

    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "").trim();
    const details = String(fields.get("details") ?? "").trim();
    if (!name || !details) {
      setError("请填写工作室名称和经营说明。");
      return;
    }
    if (attempt.current?.name !== name || attempt.current.details !== details) {
      attempt.current = { id: crypto.randomUUID(), name, details };
    }

    inFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { application } = await requestPrivateApi<{ application: StudioApplication }>(APPLICATIONS, attempt.current);
      attempt.current = null;
      setApplications((items) => [application, ...(items ?? []).filter(({ id }) => id !== application.id)]);
      setMessage("申请已提交。通过审核后可进入工作室。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败，请重试。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const pending = applications?.find(({ status }) => status === "pending");

  async function supplement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending || inFlight.current) return;
    const details = String(new FormData(event.currentTarget).get("supplement") ?? "").trim();
    if (!details) {
      setError("请填写经营说明。");
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { application } = await requestPrivateApi<{ application: StudioApplication }>(
        APPLICATIONS, { id: pending.id, details }, undefined, "PATCH",
      );
      setApplications((items) => (items ?? []).map((item) => item.id === application.id ? application : item));
      setEditing(false);
      setMessage("经营说明已更新，申请仍在审核中。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "补充资料失败，请重试。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const rejected = applications?.[0]?.status === "rejected" ? applications[0] : undefined;
  const unlocked = applications !== null && !pending;
  return (
    <section id="studio-applications" className="grid scroll-mt-16 gap-3 border bg-bg-elevated p-4" aria-labelledby="studio-applications-heading">
      <div>
        <h2 id="studio-applications-heading" className="font-semibold">工作室入驻</h2>
        <p className="text-sm text-text-secondary">创建新的工作室需要平台审核。已有成员可直接选择工作室，受邀成员可从邀请链接加入。</p>
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <div>
        <Button variant="outline" size="sm" type="button" disabled={busy} onClick={() => {
          setError("");
          setEditing(false);
          setReload((value) => value + 1);
        }}>刷新申请进度</Button>
      </div>
      {!applications && !error && <p role="status">正在读取入驻进度…</p>}
      {!!applications?.length && <ul aria-label="申请记录" className="grid gap-2">
        {applications.map((application) => <li key={application.id} className="grid gap-1 border-b pb-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-words font-medium">{application.name}</h3>
            <span className="text-sm">{APPLICATION_STATUS_LABEL[application.status]}</span>
          </div>
          <time className="text-sm text-text-secondary" dateTime={application.submittedAt}>{new Date(application.submittedAt).toLocaleString("zh-CN")}</time>
          {application.reason && <p className="whitespace-pre-wrap break-words text-sm">{application.reason}</p>}
          {application.status === "active" && application.studioId && (
            <Link href="/settings/studio/select" className="w-fit text-sm underline">选择已激活工作室</Link>
          )}
        </li>)}
      </ul>}
      {pending && !editing && <Button type="button" className="justify-self-start" disabled={busy} variant="outline"
        onClick={() => setEditing(true)}>补充资料</Button>}
      {pending && editing && <form className="grid gap-3" onSubmit={(event) => void supplement(event)}>
        <label className="grid gap-1">补充经营说明
          <textarea name="supplement" required rows={3} maxLength={2000} defaultValue={pending.details ?? ""} className={`${FIELD} p-2`} />
        </label>
        <div className="flex gap-2">
          <Button disabled={busy} type="submit">保存补充资料</Button>
          <Button disabled={busy} type="button" variant="outline" onClick={() => setEditing(false)}>取消</Button>
        </div>
      </form>}
      {unlocked && <form className="grid gap-3" key={rejected?.id ?? "new"} onSubmit={(event) => void submit(event)}>
        <label className="grid gap-1">工作室名称
          <input name="name" required maxLength={80} defaultValue={rejected?.name ?? ""} className={FIELD} />
        </label>
        <label className="grid gap-1">经营说明
          <textarea name="details" required rows={3} maxLength={2000} defaultValue={rejected?.details ?? ""} className={`${FIELD} p-2`} />
        </label>
        <Button type="submit" className="justify-self-start" disabled={busy}>{rejected ? "重新提交申请" : "提交入驻申请"}</Button>
      </form>}
    </section>
  );
}
