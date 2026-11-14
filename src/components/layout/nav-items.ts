import {
  ClipboardList,
  Factory,
  Package,
  LayoutDashboard,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export const primaryNav: NavItem[] = [
  { href: "/", label: "工作台", icon: LayoutDashboard },
  { href: "/production", label: "生产", icon: Factory },
  { href: "/inventory", label: "库存", icon: Package },
  { href: "/commerce", label: "经营", icon: ClipboardList },
];
