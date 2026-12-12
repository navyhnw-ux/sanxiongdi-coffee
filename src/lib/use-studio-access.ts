"use client";

import { useStudioMembership } from "@/components/layout/studio-membership-context";
import { canWriteBusiness, type StudioRole } from "@/lib/studio-roles";

export function useStudioAccess() {
  const { state } = useStudioMembership();
  const role: StudioRole | null =
    state.kind === "local" ? "owner" : state.kind === "ready" ? state.membership.role : null;
  const canWrite = canWriteBusiness(role) &&
    (state.kind === "local" || (state.kind === "ready" && state.membership.capabilities.coreWrite === true));

  return { role, ready: state.kind !== "loading", canWrite };
}
