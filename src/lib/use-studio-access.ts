"use client";

import { useEffect, useState } from "react";
import {
  canWriteBusiness,
  type StudioRole,
} from "@/lib/studio-roles";

export function useStudioAccess() {
  const [role, setRole] = useState<StudioRole | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/studio/members");
        const json = await res.json();
        const next = json?.value?.studio?.role as StudioRole | undefined;
        if (!cancelled && next) setRole(next);
      } catch {
        // 角色接口失败时不把只读误判成可写之外的新权限。
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const canWrite = !ready ? false : role == null ? true : canWriteBusiness(role);
  return { role, ready, canWrite };
}
