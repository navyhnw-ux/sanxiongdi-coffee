import { cn } from "@/lib/utils";

export type PhaseSegment = {
  id: string;
  label: string;
  /** 0–1 share of total duration */
  share: number;
  tone: "dry" | "maillard" | "dev";
};

const toneBg: Record<PhaseSegment["tone"], string> = {
  dry: "bg-phase-dry",
  maillard: "bg-phase-maillard",
  dev: "bg-phase-dev",
};

export function PhaseBar({
  segments,
  className,
}: {
  segments: PhaseSegment[];
  className?: string;
}) {
  const total = segments.reduce((s, p) => s + p.share, 0) || 1;
  return (
    <div className={cn("space-y-1.5", className)}>
      <div
        className="flex h-2 w-full overflow-hidden rounded-sm border border-border"
        role="img"
        aria-label="烘焙阶段条"
      >
        {segments.map((seg) => (
          <div
            key={seg.id}
            className={cn("h-full min-w-0", toneBg[seg.tone])}
            style={{ flexGrow: seg.share / total, flexBasis: 0 }}
            title={seg.label}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-secondary">
        {segments.map((seg) => (
          <li key={seg.id} className="inline-flex items-center gap-1.5">
            <span
              className={cn("inline-block size-2 rounded-sm", toneBg[seg.tone])}
              aria-hidden
            />
            {seg.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
