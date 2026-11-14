import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function ProductionPage() {
  return (
    <ModulePlaceholder
      title="生产"
      description="生豆档案、烘焙批次、曲线、杯测、配方与包装集中在此。"
      links={[
        { href: "/production/roasts/new", label: "新建烘焙" },
        { href: "/production/cupping/new", label: "新建杯测" },
        { href: "/production/cupping", label: "杯测列表" },
        { href: "/production/compare", label: "批次比较" },
        { href: "/production/experiments", label: "受控实验" },
        { href: "/production/roasts", label: "烘焙批次列表" },
        { href: "/production/recipes", label: "配方版本" },
      ]}
      sprintNote="Sprint 4：杯测模板版本、质量状态联动、批次比较与受控实验。"
    />
  );
}
