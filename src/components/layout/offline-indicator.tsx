"use client";

import { useEffect, useState } from "react";
import { StatusChip } from "@/components/ui/status-chip";

export function OfflineIndicator() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (online) return null;
  return <StatusChip label="离线" tone="warn" />;
}
