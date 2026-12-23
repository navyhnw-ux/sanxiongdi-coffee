import type { StudioMembership } from "@/lib/studio-membership";
export type { StudioMembership } from "@/lib/studio-membership";

type MembershipResult =
  | { ok: true; value: StudioMembership }
  | { ok: false; error: { code: string; message: string } };

export const STUDIO_MEMBERSHIP_PATH = "/settings/studio/membership";

export async function requestStudioMembership(options?: {
  signal?: AbortSignal;
  trialStudioId?: string;
}): Promise<MembershipResult> {
  const response = await fetch("/api/studio/membership", {
    cache: "no-store",
    signal: options?.signal,
    ...(options?.trialStudioId && {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ studioId: options.trialStudioId }),
    }),
  });
  const result = await response.json() as MembershipResult;
  if (response.ok && result.ok && result.value?.studioId) return result;
  if (!result.ok && result.error?.message) return result;
  throw new Error("暂时无法读取会员权限，请重试。");
}
