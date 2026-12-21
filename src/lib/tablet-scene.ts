import { canWriteBusiness, type StudioRole } from "@/lib/studio-roles";

/** 烘焙师、店员、管理。权限仍看工作室角色，场景只改首页和导航。 */
export type TabletScene = "roast" | "floor" | "admin";

export type TabletNavItem = {
  href: string;
  label: string;
};

export function isTabletScene(value: unknown): value is TabletScene {
  return value === "roast" || value === "floor" || value === "admin";
}

export function canOpenAdmin(role: StudioRole | null | undefined) {
  return role === "owner" || role === "manager";
}

/** 管理默认进门店；烘豆师和只读默认进生产。用户手动切换后以本地选择为准。 */
export function defaultTabletScene(role: StudioRole | null): TabletScene {
  if (role === "owner" || role === "manager" || role === "sales") return "floor";
  return "roast";
}

export function tabletNav(scene: TabletScene, role: StudioRole | null = null): TabletNavItem[] {
  if (scene === "admin") {
    if (!canOpenAdmin(role)) return tabletNav("roast", role);
    return [
      { href: "/tablet/home", label: "概况" },
      { href: "/tablet/inventory", label: "库存" },
      { href: "/tablet/quality", label: "异常与杯测" },
      { href: "/tablet/roast", label: "生产进度" },
      { href: "/tablet/orders", label: "销售" },
    ];
  }
  if (scene === "floor") {
    return [
      { href: "/tablet/home", label: "门店" },
      { href: "/tablet/counter", label: "称重销售" },
      { href: "/tablet/orders", label: "现场订单" },
      { href: "/tablet/preorders", label: "预烘焙" },
      { href: "/tablet/inventory", label: "库存" },
      { href: "/tablet/scan", label: "扫码" },
    ];
  }
  return [
    { href: "/tablet/home", label: "生产" },
    { href: "/tablet/roast", label: "烘焙" },
    { href: "/tablet/batches", label: "批次" },
    { href: "/tablet/inventory", label: "库存" },
    { href: "/tablet/stock", label: "领料入库" },
    { href: "/tablet/packaging", label: "包装" },
    { href: "/tablet/quality", label: "杯测" },
  ];
}

export function canSettleCounter(role: StudioRole | null | undefined) {
  return role === "sales" || canWriteBusiness(role);
}

/** 从门店首页到结算完成的主路径步数：选规格、袋数、重量、顾客、结算。 */
export const FLOOR_SALE_STEPS = ["选规格", "确认袋数", "核对单袋重量", "选择顾客", "结算"] as const;
