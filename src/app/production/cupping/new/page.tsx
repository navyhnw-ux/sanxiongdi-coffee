import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function NewCuppingPage() {
  return (
    <ModulePlaceholder
      title="新建杯测"
      description="选择熟豆批次后自动关联烘焙批次、生豆 Lot 与曲线。"
      links={[
        { href: "/production/cupping", label: "返回杯测列表" },
        { href: "/", label: "返回工作台" },
      ]}
      sprintNote="提交后可选择待复测 / 放行 / 隔离，并需明确确认是否改变库存质量状态。"
    />
  );
}
