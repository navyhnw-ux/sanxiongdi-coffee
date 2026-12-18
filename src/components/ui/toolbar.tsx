import { cn } from "@/lib/utils";

export function Toolbar({
  children,
  className,
  title,
  description,
  sectionLabel,
}: {
  children?: React.ReactNode;
  className?: string;
  title?: string;
  description?: string;
  sectionLabel?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-end sm:justify-between",
        sectionLabel && "os-workspace-heading",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        {sectionLabel ? <p className="os-workspace-label">{sectionLabel}</p> : null}
        {title ? (
          <h1 className="break-words text-xl font-semibold tracking-tight text-foreground md:text-[22px]">
            {title}
          </h1>
        ) : null}
        {description ? (
          <p className="break-words text-sm text-text-secondary">{description}</p>
        ) : null}
      </div>
      {children ? (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      ) : null}
    </div>
  );
}
