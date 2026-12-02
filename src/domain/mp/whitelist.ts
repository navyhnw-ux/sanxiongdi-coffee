const FORBIDDEN_KEY =
  /(cost|supplier|recipe|ratio|cupping|owner_?id|studio_?id|session_?key|app_?secret|service_?role|flavor_direction|internal_?note|roastCurve|roastParameter|roastProfile|released_?bags|reserved_?bags|on_?hand|stock_?qty|green_bean|bom)/i;

export function findForbiddenKeys(value: unknown, path = "$"): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      findForbiddenKeys(item, `${path}[${index}]`),
    );
  }
  if (!value || typeof value !== "object") return [];
  const found: string[] = [];
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const here = `${path}.${key}`;
    if (FORBIDDEN_KEY.test(key)) found.push(here);
    found.push(...findForbiddenKeys(child, here));
  }
  return found;
}

/** 原始 JSON 不得出现这些内部字段名。 */
export function findForbiddenJsonTokens(json: string): string[] {
  const tokens = [
    "cost",
    "supplier",
    "recipe",
    "ratio",
    "cupping",
    "owner_id",
    "ownerId",
    "studio_id",
    "studioId",
    "session_key",
    "sessionKey",
    "appSecret",
    "app_secret",
    "service_role",
    "flavor_direction",
    "released_bags",
    "reserved_bags",
    "unit_cost",
  ];
  return tokens.filter((token) => json.toLowerCase().includes(token.toLowerCase()));
}
