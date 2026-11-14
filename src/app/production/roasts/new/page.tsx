import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function NewRoastPage() {
  return (
    <ModulePlaceholder
      title="新建烘焙"
      description="分步：选生豆 → 生产设置 → 确认领料 → 开始烘焙。系统不自动扣库存。"
      links={[
        { href: "/production/roasts", label: "返回批次列表" },
        { href: "/inventory", label: "查看生豆可用库存" },
      ]}
      sprintNote="Sprint 2 实现分步表单与领料事务；当前为入口占位。"
    />
  );
}
