import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function ShipmentsPage() {
  return (
    <ModulePlaceholder
      title="出库"
      description="支持部分出库；已过账出库不可删除，错误用反向流水修正。"
      links={[{ href: "/commerce", label: "返回经营" }]}
      sprintNote="出库扣减实物并释放对应预留。"
    />
  );
}
