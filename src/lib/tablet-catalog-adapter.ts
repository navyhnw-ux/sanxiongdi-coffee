import { findMenuProduct } from "@/domain/mp/menu-catalog";

/**
 * Codex 尚未在 Issue #18 公布统一豆款 ID。
 * 空映射表示没有外部别名。收到清单前，只接受官方菜单 productId。
 */
export const EXTERNAL_BEAN_ID_MAP: Readonly<Record<string, string>> = {};

export function resolveOfficialProductId(raw: string): string | null {
  const token = raw.trim();
  if (!token) return null;
  const mapped = EXTERNAL_BEAN_ID_MAP[token] ?? token;
  return findMenuProduct(mapped)?.productId ?? null;
}
