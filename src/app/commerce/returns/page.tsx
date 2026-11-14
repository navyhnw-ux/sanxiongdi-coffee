import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function ReturnsPage() {
  return (
    <ModulePlaceholder
      title="退货"
      description="退货先进入待检，不自动回到可售库存；质检放行后才回可用。"
      links={[{ href: "/commerce", label: "返回经营" }]}
      sprintNote="Sprint 6 实现退货待检与放行/报损。"
    />
  );
}
