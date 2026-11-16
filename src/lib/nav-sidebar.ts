/**
 * 侧栏分组展开：默认仅展开当前激活一级组，避免生产子项撑满首屏。
 */

export function isSidebarGroupOpen(
  groupId: string,
  activeGroupId: string | undefined,
  manualOpen: Record<string, boolean>,
): boolean {
  if (groupId === "workbench") return true;
  if (Object.prototype.hasOwnProperty.call(manualOpen, groupId)) {
    return Boolean(manualOpen[groupId]);
  }
  return activeGroupId === groupId;
}

export function toggleManualOpen(
  groupId: string,
  currentlyOpen: boolean,
  prev: Record<string, boolean>,
): Record<string, boolean> {
  return { ...prev, [groupId]: !currentlyOpen };
}

/** 进入某一级路由时强制展开该组（保留用户对其它组的手动开关） */
export function ensureActiveGroupOpen(
  activeGroupId: string | undefined,
  prev: Record<string, boolean>,
): Record<string, boolean> {
  if (!activeGroupId || activeGroupId === "workbench") return prev;
  if (prev[activeGroupId] === true) return prev;
  return { ...prev, [activeGroupId]: true };
}
