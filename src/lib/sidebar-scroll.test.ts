import { describe, expect, it, vi } from "vitest";
import { scrollActiveSidebarLeafIntoView } from "./sidebar-scroll";

describe("scrollActiveSidebarLeafIntoView", () => {
  it("无列表或无激活项时不抛错", () => {
    expect(() => scrollActiveSidebarLeafIntoView(null)).not.toThrow();
    const listEl = {
      querySelector: () => null,
    } as unknown as HTMLElement;
    expect(() => scrollActiveSidebarLeafIntoView(listEl)).not.toThrow();
  });

  it("对激活叶调用 scrollIntoView", async () => {
    const spy = vi.fn();
    const active = { scrollIntoView: spy };
    const listEl = {
      querySelector: () => active,
    } as unknown as HTMLElement;
    scrollActiveSidebarLeafIntoView(listEl);
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(spy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
  });
});

