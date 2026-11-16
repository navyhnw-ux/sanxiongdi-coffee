/**
 * 将侧栏分组内当前激活叶链接滚入该分组的 overflow 可视区。
 * 不展开其它一级组，不改变导航数据。
 */
export function scrollActiveSidebarLeafIntoView(
  listEl: HTMLElement | null,
): void {
  if (!listEl) return;
  const active = listEl.querySelector<HTMLElement>(
    '[data-sidebar-leaf-active="true"]',
  );
  if (!active) return;
  // 布局完成后再滚，避免 max-h 未生效时 nearest 失效
  const schedule =
    typeof requestAnimationFrame === "function"
      ? requestAnimationFrame
      : (cb: () => void) => setTimeout(cb, 0);
  schedule(() => {
    active.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}
