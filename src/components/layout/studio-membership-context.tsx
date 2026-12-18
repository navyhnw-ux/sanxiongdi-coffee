"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  requestStudioMembership,
  STUDIO_MEMBERSHIP_PATH,
  type StudioMembership,
} from "@/lib/studio-membership-client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

type MembershipState =
  | { kind: "local" | "loading" }
  | { kind: "error"; code: string; message: string }
  | { kind: "ready"; membership: StudioMembership };

const Context = createContext<{
  state: MembershipState;
  refresh: () => void;
  update: (membership: StudioMembership) => void;
} | null>(null);

export function StudioMembershipProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const [state, setState] = useState<MembershipState>({ kind: configured ? "loading" : "local" });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!configured) return;
    const controller = new AbortController();
    void requestStudioMembership({ signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { kind: "ready", membership: result.value } : { kind: "error", ...result.error });
    }).catch(() => {
      if (!controller.signal.aborted) {
        setState({ kind: "error", code: "QUERY_FAILED", message: "暂时无法读取会员权限，请重试。" });
      }
    });
    return () => controller.abort();
  }, [configured, revision]);

  function refresh() {
    setState({ kind: "loading" });
    setRevision((current) => current + 1);
  }

  return (
    <Context.Provider value={{
      state,
      refresh,
      update: (membership) => setState({ kind: "ready", membership }),
    }}>
      {children}
    </Context.Provider>
  );
}

export function useStudioMembership() {
  const context = useContext(Context);
  if (!context) throw new Error("StudioMembershipProvider is required");
  return context;
}

export function StudioMembershipNotice() {
  const { state } = useStudioMembership();
  if (state.kind !== "ready" || state.membership.capabilities.coreWrite) return null;

  return (
    <div role="status" className="mb-4 flex flex-wrap gap-x-3 gap-y-1 rounded-md border border-border bg-bg-subtle px-4 py-3 text-sm">
      <p>
        {state.membership.status === "expired" ? "工作室会员已到期。" : "当前套餐仅支持查看台账与基础导出。"}
        {state.membership.status === "expired" && "历史记录和基础导出仍可用。"}
      </p>
      <Link className="font-medium text-primary underline" href={STUDIO_MEMBERSHIP_PATH}>
        查看会员权益
      </Link>
    </div>
  );
}
