import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function ProductionPage() {
  return (
    <ModulePlaceholder
      title="生产"
      description="生豆档案、烘焙批次、曲线、杯测、配方与包装集中在此。"
      links={[
        { href: "/production/roasts/new", label: "新建烘焙" },
        { href: "/production/cupping/new", label: "新建杯测" },
        { href: "/production/roasts", label: "烘焙批次列表" },
        { href: "/production/recipes", label: "配方版本" },
      ]}
      sprintNote="Sprint 2 起实现烘焙状态机与领料；Sprint 3 曲线引擎；Sprint 4 杯测。"
    />
  );
}
