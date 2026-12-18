export type StudioState =
  | "no_membership"
  | "selection_required"
  | "active_studio"
  | "membership_revoked"
  | "query_failed";

export function workspaceState(input: {
  active: boolean;
  previous: boolean;
  count: number | null;
  failed?: boolean;
}): StudioState {
  if (input.failed || input.count === null) return "query_failed";
  if (input.active) return "active_studio";
  if (input.previous) return "membership_revoked";
  return input.count ? "selection_required" : "no_membership";
}
