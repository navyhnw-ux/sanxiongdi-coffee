export const APPLICATION_STATUSES = ["pending", "active", "rejected"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  pending: "审核中",
  active: "已通过",
  rejected: "已拒绝",
};

export type StudioApplication = {
  id: string;
  name: string;
  details: string;
  status: ApplicationStatus;
  reason: string | null;
  studioId: string | null;
  applicantId: string;
  submittedAt: string;
  reviewedAt: string | null;
};

export async function requestApplications<T>(path: string, request?: object, signal?: AbortSignal, method: "POST" | "PATCH" = "POST"): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    signal,
    ...(request ? {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    } : {}),
  });
  const result = await response.json().catch(() => null) as
    { ok: true; value: T } | { ok: false; error: { message: string } } | null;
  if (response.ok && result?.ok) return result.value;
  throw new Error(result && !result.ok ? result.error.message : "暂时无法处理工作室申请。");
}
