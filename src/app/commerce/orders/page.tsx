import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function OrdersPage() {
  return (
    <ModulePlaceholder
      title="订单"
      description="草稿 → 已确认 → 部分发货 → 已完成。确认不等于出库；预留不等于扣减实物。"
      links={[
        { href: "/commerce/orders/new", label: "新建订单" },
        { href: "/commerce", label: "返回经营" },
      ]}
      sprintNote="工作台「尚未分配库存」的订单将跳转至此。"
    />
  );
}
