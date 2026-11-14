import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function CommercePage() {
  return (
    <ModulePlaceholder
      title="经营"
      description="客户、订单、出库、退货与成本报表。确认订单后才可预留；出库与预留分离。"
      links={[
        { href: "/commerce/orders/new", label: "新建订单" },
        { href: "/commerce/orders", label: "订单列表" },
        { href: "/commerce/shipments", label: "出库单" },
        { href: "/commerce/returns", label: "退货待检" },
      ]}
      sprintNote="Sprint 6 实现订单、预留、部分出库与退货；当前仅为导航骨架。"
    />
  );
}
