import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function RoastsPage() {
  return (
    <ModulePlaceholder
      title="烘焙批次"
      description="批次状态：草稿 → 就绪 → 烘焙中 → 待补全 → 已完成。"
      links={[
        { href: "/production/roasts/new", label: "新建烘焙" },
        { href: "/production", label: "返回生产" },
      ]}
      sprintNote="待办：补全下豆重量的批次将显示在工作台待处理列表。"
    />
  );
}
