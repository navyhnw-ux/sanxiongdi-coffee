import { StatusChip } from "./status-chip";
import { DEMO_LABEL } from "@/data/demo";

export function DemoBadge({ className }: { className?: string }) {
  return <StatusChip label={DEMO_LABEL} tone="warn" className={className} />;
}
