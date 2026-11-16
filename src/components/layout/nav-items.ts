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
  type LucideIcon,
} from "lucide-react";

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
};

/** Multi-level IA modelled on Cropster C-sar / RI sectioning */
export const navGroups: NavGroup[] = [
  {
    id: "production",
    label: "生产",
    icon: Flame,
    href: "/",
    items: [
      { href: "/", label: "工作台", icon: LayoutDashboard },
      { href: "/production/flow", label: "流程图", icon: Workflow },
      { href: "/production/roasts", label: "烘焙批次", icon: Flame },
      { href: "/production/live", label: "现场模式", icon: Radio },
      { href: "/production/roasts/new", label: "新建烘焙", icon: Flame },
      { href: "/production/suggestions", label: "建议引擎", icon: Beaker },
    ],
  },
  {
    id: "curves",
    label: "曲线",
    icon: LineChart,
    href: "/production/roasts",
    items: [
      { href: "/production/roasts", label: "曲线库", icon: LineChart },
      { href: "/production/compare", label: "曲线对比", icon: GitCompare },
    ],
  },
  {
    id: "quality",
    label: "质量",
    icon: Beaker,
    href: "/production/cupping",
    items: [
      { href: "/production/cupping", label: "杯测", icon: Beaker },
      {
        href: "/production/cupping/compare",
        label: "指标比较",
        icon: GitCompare,
      },
      { href: "/production/experiments", label: "实验", icon: FlaskConical },
    ],
  },
  {
    id: "inventory",
    label: "库存",
    icon: Leaf,
    href: "/inventory",
    items: [
      { href: "/inventory", label: "生豆", icon: Leaf },
      { href: "/commerce/trace", label: "熟豆", icon: Coffee },
      { href: "/commerce/stocktakes", label: "盘点", icon: ClipboardCheck },
      {
        href: "/inventory/reconciliation",
        label: "成品对账",
        icon: Scale,
      },
      { href: "/inventory/movements", label: "单据", icon: FileText },
    ],
  },
  {
    id: "sales",
    label: "销售",
    icon: ShoppingCart,
    href: "/commerce/orders",
    items: [
      { href: "/commerce/orders", label: "订单", icon: ShoppingCart },
      { href: "/commerce/shipments", label: "发货", icon: Truck },
    ],
  },
  {
    id: "recipes",
    label: "配方与产品",
    icon: BookOpen,
    href: "/production/recipes",
    items: [
      { href: "/production/recipes", label: "配方", icon: BookOpen },
      { href: "/production/blends", label: "拼配", icon: Coffee },
      { href: "/production/packaging", label: "包装", icon: FileText },
    ],
  },
  {
    id: "settings",
    label: "设置",
    icon: Settings,
    href: "/settings/studio",
    items: [
      { href: "/settings/studio", label: "工作室", icon: Settings },
      { href: "/settings/studio/members", label: "成员", icon: Settings },
      { href: "/settings/sync", label: "数据同步", icon: Settings },
      { href: "/production/machines", label: "机器", icon: Wrench },
      { href: "/login", label: "账号", icon: Settings },
    ],
  },
];

/** Mobile bottom tabs: 4 sections + 更多 */
export const mobilePrimaryTabs: NavGroup[] = [
  navGroups[0]!, // 生产 / 工作台
  navGroups[3]!, // 库存
  navGroups[1]!, // 曲线
  navGroups[4]!, // 销售
];

export const mobileMoreIcon = MoreHorizontal;

export function isNavActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function findActiveGroup(pathname: string): NavGroup | undefined {
  for (const group of navGroups) {
    if (group.items.some((item) => isNavActive(pathname, item.href))) {
      return group;
    }
  }
  return undefined;
}
