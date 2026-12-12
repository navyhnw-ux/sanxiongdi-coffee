"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { APPLICATION_STATUS_LABEL, type ApplicationStatus, type StudioApplication } from "@/lib/studio-application";
import { requestPrivateApi } from "@/lib/private-api-client";

const PLATFORM_APPLICATIONS = "/api/platform/applications";
const PAGE_SIZE = 50;
const FILTERS = Object.entries(APPLICATION_STATUS_LABEL) as [ApplicationStatus, string][];

export default function PlatformApplicationsPage() {
  const [filter, setFilter] = useState<ApplicationStatus>("pending");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<StudioApplication[] | null>(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [review, setReview] = useState<{ item: StudioApplication; action: "approve" | "reject" } | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ status: filter, offset: String(offset) });
    void requestPrivateApi<{ applications: StudioApplication[] }>(`${PLATFORM_APPLICATIONS}?${query}`, undefined, controller.signal)
      .then(({ applications }) => {
        if (!controller.signal.aborted) setRows(applications);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "读取失败。");
      });
    return () => controller.abort();
  }, [filter, offset, retry]);

  function refresh(nextFilter = filter, nextOffset = offset) {
    setError("");
    setRows(null);
    setReview(null);
    setFilter(nextFilter);
    setOffset(nextOffset);
    setRetry((n) => n + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || inFlight.current) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (review.action === "reject" && !reason) {
      setError("请填写拒绝原因。");
      return;
    }
    setError("");
    setMessage("");
    setBusy(true);
    inFlight.current = true;
    try {
      await requestPrivateApi(PLATFORM_APPLICATIONS, { id: review.item.id, action: review.action, reason });
      refresh();
      setMessage(review.action === "approve" ? "工作室已激活，所有者已绑定。" : "申请已拒绝，申请人可查看原因并重新提交。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "审核操作失败。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid max-w-5xl gap-4 p-4 md:p-8">
      <Link className="w-fit underline" href="/platform">返回平台管理</Link>
      <h1 className="text-2xl font-semibold">工作室入驻审核</h1>
      <nav className="flex flex-wrap gap-2" aria-label="审核状态">
        {FILTERS.map(([status, label]) => <Button key={status} type="button" disabled={busy}
          aria-pressed={filter === status} variant={filter === status ? "default" : "outline"} onClick={() => {
            setMessage("");
            refresh(status, 0);
          }}>{label}</Button>)}
        <Button type="button" disabled={busy} variant="outline" onClick={() => refresh()}>刷新</Button>
      </nav>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!rows && !error && <p role="status">正在读取申请…</p>}
      {rows?.length === 0 && <p>当前状态暂无申请。</p>}
      {rows?.map((item) => (
        <article key={item.id} className="grid gap-3 border bg-bg-elevated p-4" aria-label={item.name}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="min-w-0 break-words font-semibold">{item.name}</h2>
            <span>{APPLICATION_STATUS_LABEL[item.status]}</span>
          </div>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div className="min-w-0 break-words"><dt>申请人 ID</dt><dd>{item.applicantId}</dd></div>
            <div><dt>申请时间</dt><dd><time dateTime={item.submittedAt}>{new Date(item.submittedAt).toLocaleString("zh-CN")}</time></dd></div>
            <div className="sm:col-span-2"><dt>经营说明</dt><dd className="whitespace-pre-wrap break-words">{item.details}</dd></div>
            {item.reason && <div className="sm:col-span-2"><dt>审核结果说明</dt><dd className="whitespace-pre-wrap break-words">{item.reason}</dd></div>}
            {item.studioId && <div><dt>激活工作室</dt><dd><Link href={`/platform/membership?studioId=${encodeURIComponent(item.studioId)}`} className="underline">查看套餐与授权</Link></dd></div>}
          </dl>
          {item.status === "pending" && review?.item.id !== item.id && <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setReview({ item, action: "approve" })}>通过</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setReview({ item, action: "reject" })}>拒绝</Button>
          </div>}
          {review?.item.id === item.id && <form key={review.action} className="grid gap-2 border-t pt-3" onSubmit={(event) => void submit(event)}>
            <label className="grid gap-1">{review.action === "reject" ? "拒绝原因" : "审核备注（可选）"}
              <textarea name="reason" rows={2} maxLength={1000} required={review.action === "reject"} className="rounded border bg-background p-2" />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} type="submit">{review.action === "approve" ? "确认通过并激活" : "确认拒绝"}</Button>
              <Button disabled={busy} type="button" variant="outline" onClick={() => setReview(null)}>取消</Button>
            </div>
          </form>}
        </article>
      ))}
      <div className="flex gap-2">
        {offset > 0 && <Button disabled={busy} variant="outline" onClick={() => refresh(filter, offset - PAGE_SIZE)}>上一页</Button>}
        {rows?.length === PAGE_SIZE && <Button disabled={busy} variant="outline" onClick={() => refresh(filter, offset + PAGE_SIZE)}>下一页</Button>}
      </div>
    </main>
  );
}
