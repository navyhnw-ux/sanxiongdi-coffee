import { describe, expect, it } from "vitest";
import { resolveActiveNavHref } from "@/lib/nav-ia";
import { navGroups } from "./nav-items";

function activeCount(pathname: string) {
  const active = resolveActiveNavHref(pathname, navGroups);
  return navGroups
    .flatMap((g) => g.items)
    .filter((item) => item.href === active).length;
}

describe("侧栏只高亮一项（全导航最长匹配）", () => {
  it.each([
    ["/", "/"],
    ["/production/roasts", "/production/roasts"],
    ["/production/roasts/new", "/production/roasts/new"],
    ["/production/roasts/abc-123", "/production/roasts"],
    ["/production/cupping/compare", "/production/cupping/compare"],
    ["/production/cupping/new", "/production/cupping"],
    ["/production/suggestions", "/production/suggestions"],
    ["/production/experiments/x", "/production/experiments"],
    ["/settings/studio/members", "/settings/studio/members"],
    ["/inventory/receipts/new", "/inventory/receipts/new"],
  ])("%s → %s", (pathname, expected) => {
    expect(resolveActiveNavHref(pathname, navGroups)).toBe(expected);
    expect(activeCount(pathname)).toBe(1);
  });

  it("未知路径不高亮任何叶", () => {
    expect(resolveActiveNavHref("/login", navGroups)).toBeUndefined();
  });
});
