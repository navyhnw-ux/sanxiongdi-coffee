import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function NewOrderPage() {
  return (
    <ModulePlaceholder
      title="新建订单"
      description="确认订单后才允许预留；出库前再次校验质量状态、预留数量和实际库存。"
      links={[
        { href: "/commerce/orders", label: "返回订单列表" },
        { href: "/", label: "返回工作台" },
      ]}
      sprintNote="Sprint 6 实现；重复提交将使用幂等键防止重复过账。"
    />
  );
}
