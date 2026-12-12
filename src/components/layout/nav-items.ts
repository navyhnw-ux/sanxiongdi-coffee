import {
  LayoutDashboard,
  Flame,
  Radio,
  Workflow,
  LineChart,
  GitCompare,
  Beaker,
  FlaskConical,
  Leaf,
  Coffee,
  ClipboardCheck,
  FileText,
  ShoppingCart,
  Truck,
  BookOpen,
  Settings,
  Wrench,
  MoreHorizontal,
  Scale,
  RotateCcw,
  type LucideIcon,
} from "lucide-react";
import { STUDIO_MEMBERSHIP_PATH } from "@/lib/studio-membership-client";
import {
  isNavLeafActive,
  resolvePrimaryNavId,
} from "@/lib/nav-ia";

export type NavLeaf = {
  href: string;
  label: string;
  icon?: LucideIcon;
};

export type NavGroup = {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Primary destination when tapping the group on mobile tab bar */
  href: string;
  items: NavLeaf[];
  /** 侧栏底部次级区（设置等），不进手机四主栏 */
  secondary?: boolean;
};

/**
 * PRD V2.2 一级：工作台 / 生产 / 库存 / 经营；
 * 曲线·质量·配方并入生产；设置为次级。
 */
export const navGroups: NavGroup[] = [
  {
    id: "workbench",
    label: "工作台",
    icon: LayoutDashboard,
    href: "/",
    items: [{ href: "/", label: "今日概览", icon: LayoutDashboard }],
  },
  {
    id: "production",
    label: "生产",
    icon: Flame,
    href: "/production/roasts",
    items: [
      { href: "/production/roasts", label: "烘焙批次", icon: Flame },
      { href: "/production/live", label: "现场烘焙", icon: Radio },
      { href: "/production/roasts/new", label: "新建烘焙", icon: Flame },
      { href: "/production/flow", label: "流程图", icon: Workflow },
      { href: "/production/compare", label: "曲线对比", icon: GitCompare },
      { href: "/production/cupping", label: "杯测", icon: Beaker },
      {
        href: "/production/cupping/compare",
        label: "指标比较",
        icon: GitCompare,
      },
      { href: "/production/experiments", label: "实验", icon: FlaskConical },
      { href: "/production/suggestions", label: "建议引擎", icon: Beaker },
      { href: "/production/recipes", label: "配方", icon: BookOpen },
      { href: "/production/blends", label: "拼配", icon: Coffee },
      { href: "/production/packaging", label: "包装", icon: FileText },
      { href: "/production/machines", label: "机器", icon: Wrench },
    ],
  },
  {
    id: "inventory",
    label: "库存",
    icon: Leaf,
    href: "/inventory",
    items: [
      { href: "/inventory", label: "生豆", icon: Leaf },
      { href: "/commerce/trace", label: "熟豆 / 成品", icon: Coffee },
      { href: "/inventory/movements", label: "单据 / 流水", icon: FileText },
      { href: "/commerce/stocktakes", label: "盘点", icon: ClipboardCheck },
      {
        href: "/inventory/reconciliation",
        label: "成品对账",
        icon: Scale,
      },
      { href: "/inventory/receipts/new", label: "生豆入库", icon: Leaf },
    ],
  },
  {
    id: "commerce",
    label: "经营",
    icon: ShoppingCart,
    href: "/commerce/orders",
    items: [
      { href: "/commerce/orders", label: "订单", icon: ShoppingCart },
      { href: "/commerce/shipments", label: "发货 / 出库", icon: Truck },
      { href: "/commerce/returns", label: "退货", icon: RotateCcw },
    ],
  },
  {
    id: "settings",
    label: "设置",
    icon: Settings,
    href: "/settings/studio",
    secondary: true,
    items: [
      { href: "/settings/studio", label: "工作室", icon: Settings },
      { href: "/settings/studio/members", label: "成员", icon: Settings },
      { href: STUDIO_MEMBERSHIP_PATH, label: "会员与升级", icon: Settings },
      { href: "/settings/sync", label: "数据同步", icon: Settings },
      // 账号入口仅保留顶栏「账号」，避免重复
    ],
  },
];

/** 手机底部四主栏（不含「更多」） */
export const mobilePrimaryTabs: NavGroup[] = [
  navGroups.find((g) => g.id === "workbench")!,
  navGroups.find((g) => g.id === "production")!,
  navGroups.find((g) => g.id === "inventory")!,
  navGroups.find((g) => g.id === "commerce")!,
];

export const mobileMoreIcon = MoreHorizontal;

/** @deprecated 使用 isNavLeafActive；保留别名兼容 */
export function isNavActive(pathname: string, href: string) {
  return isNavLeafActive(pathname, href);
}

export function findActiveGroup(pathname: string): NavGroup | undefined {
  const id = resolvePrimaryNavId(pathname, navGroups);
  if (!id) {
    // 设置等次级
    for (const group of navGroups) {
      if (group.items.some((item) => isNavLeafActive(pathname, item.href))) {
        return group;
      }
    }
    return undefined;
  }
  return navGroups.find((g) => g.id === id);
}

export { LineChart };
