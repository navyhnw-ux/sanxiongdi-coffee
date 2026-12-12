import type { ShelfQuery } from "./brand-shelf";

const KINDS = new Set(["all", "blend", "single", "blind_box"]);
const OFFERS = new Set(["all", "sellable", "menu_unmapped", "candidate"]);
const GROUPS = new Set(["", "floral", "fruit", "sweet", "cocoa", "wood"]);

/** 首页把筛选意图交给豆单。只接受已知字段，忽略空链接和任意参数。 */
export function readCatalogIntent(raw: string): Pick<ShelfQuery, "kind" | "offer" | "group"> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as { kind?: unknown; offer?: unknown; group?: unknown };
  const kind = typeof record.kind === "string" && KINDS.has(record.kind) ? record.kind : "all";
  const offer = typeof record.offer === "string" && OFFERS.has(record.offer) ? record.offer : "all";
  const group = typeof record.group === "string" && GROUPS.has(record.group) ? record.group : "";
  if (kind === "all" && offer === "all" && group === "") return null;
  return {
    kind: kind as ShelfQuery["kind"],
    offer: offer as ShelfQuery["offer"],
    group,
  };
}
