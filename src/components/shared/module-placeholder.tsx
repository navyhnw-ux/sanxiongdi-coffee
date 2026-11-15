import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DEMO_LABEL } from "@/data/demo";
import { cn } from "@/lib/utils";

type LinkItem = { href: string; label: string };

export function ModulePlaceholder({
  title,
  description,
  links,
  sprintNote,
}: {
  title: string;
  description: string;
  links: LinkItem[];
  sprintNote: string;
}) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="animate-fade-up flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink md:text-4xl">
            {title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <Badge
          variant="outline"
          className="shrink-0 border-warning/40 bg-warning/15 text-warning-foreground"
        >
          {DEMO_LABEL}
        </Badge>
      </div>

      <section className="animate-fade-up-delay-1 rounded-xl border border-border/80 bg-card/80 p-4 md:p-5">
        <h2 className="text-sm font-medium text-muted-foreground">入口</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-12 w-full justify-start px-4",
                )}
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted-foreground">{sprintNote}</p>
      </section>
    </div>
  );
}
