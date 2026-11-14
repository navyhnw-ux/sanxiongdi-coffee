import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function RecipesPage() {
  return (
    <ModulePlaceholder
      title="配方"
      description="已发布且被生产引用的版本不可修改；修改必须新建版本。"
      links={[{ href: "/production", label: "返回生产" }]}
      sprintNote="Sprint 5 实现配方版本、拼配与包装 BOM。"
    />
  );
}
