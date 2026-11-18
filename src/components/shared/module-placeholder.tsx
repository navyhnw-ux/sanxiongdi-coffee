import Link from "next/link";
import { DemoBadge } from "@/components/ui/demo-badge";
import { Toolbar } from "@/components/ui/toolbar";

type LinkItem = { href: string; label: string };

export function ModulePlaceholder({
  title,
  description,
  links,
}: {
  title: string;
  description: string;
  links: LinkItem[];
  /** @deprecated unused; kept optional for call-site compatibility */
  sprintNote?: string;
}) {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar title={title} description={description}>
        <DemoBadge />
      </Toolbar>
      <ul className="divide-y divide-border border border-border sm:grid sm:grid-cols-2 sm:divide-y-0">
        {links.map((link) => (
          <li
            key={link.href}
            className="border-b border-border sm:border-b sm:odd:border-r"
          >
            <Link
              href={link.href}
              className="flex min-h-12 items-center px-3 text-sm text-foreground transition hover:bg-bg-subtle"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
