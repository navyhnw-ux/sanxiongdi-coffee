import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function ProductionPage() {
  return (
    <ModulePlaceholder
      title="生产"
      description="烘焙、曲线、杯测、配方与包装的快捷入口。"
      links={[
        { href: "/production/roasts/new", label: "新建烘焙" },
        { href: "/production/live", label: "现场模式" },
        { href: "/production/cupping", label: "杯测" },
        { href: "/production/cupping/compare", label: "指标比较" },
        { href: "/production/compare", label: "曲线对比" },
        { href: "/production/experiments", label: "受控实验" },
        { href: "/production/suggestions", label: "建议引擎" },
        { href: "/production/machines", label: "设备" },
        { href: "/production/roasts", label: "烘焙批次" },
        { href: "/production/recipes", label: "配方" },
        { href: "/production/blends", label: "拼配" },
        { href: "/production/packaging", label: "包装" },
      ]}
    />
  );
}
