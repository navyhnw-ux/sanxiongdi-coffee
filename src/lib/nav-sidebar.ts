/**
 * 侧栏分组展开：激活一级组始终展开；其余默认折叠，允许手动 Peek。
 * 避免生产子项默认撑满首屏，导致库存/经营被挤出可视区。
 */

export function isSidebarGroupOpen(
  groupId: string,
  activeGroupId: string | undefined,
  peekedOpen: Record<string, boolean>,
): boolean {
  if (groupId === "workbench") return true;
  if (activeGroupId === groupId) return true;
  return Boolean(peekedOpen[groupId]);
}

/** 仅非激活组可切换 Peek；激活组保持展开 */
export function togglePeekedOpen(
  groupId: string,
  activeGroupId: string | undefined,
  prev: Record<string, boolean>,
): Record<string, boolean> {
  if (groupId === "workbench" || groupId === activeGroupId) return prev;
  return { ...prev, [groupId]: !prev[groupId] };
}
