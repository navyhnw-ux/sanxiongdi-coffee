import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function NewReceiptPage() {
  return (
    <ModulePlaceholder
      title="生豆入库"
      description="草稿可编辑；过账后生成入库流水，禁止直接编辑，只能冲销重建。"
      links={[
        { href: "/inventory", label: "返回库存" },
        { href: "/", label: "返回工作台" },
      ]}
      sprintNote="Sprint 1 实现入库单、流水与余额投影；数量以整数克存储。"
    />
  );
}
