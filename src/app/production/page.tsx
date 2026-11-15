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
        { href: "/production/suggestions", label: "建议引擎（试验）" },
        { href: "/production/machines", label: "设备 / 机边读取" },
        { href: "/production/roasts", label: "烘焙批次列表" },
        { href: "/production/recipes", label: "配方版本" },
        { href: "/production/blends", label: "拼配生产" },
        { href: "/production/packaging", label: "包装" },
      ]}
      sprintNote="Sprint 7：同机历史检索、数据质量诊断、候选假设与实验建议（非自动下发）。"
    />
  );
}
