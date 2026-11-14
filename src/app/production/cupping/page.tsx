import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function CuppingPage() {
  return (
    <ModulePlaceholder
      title="杯测"
      description="先记录观察，再评分；缺陷标签不自动推断唯一病因。"
      links={[
        { href: "/production/cupping/new", label: "新建杯测" },
        { href: "/production", label: "返回生产" },
      ]}
      sprintNote="Sprint 4 实现模板版本、质量状态联动。"
    />
  );
}
