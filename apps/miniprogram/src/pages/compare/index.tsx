import { Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { findBrandEntry, officialPriceText } from "../../domain/brand-shelf";
import { Empty } from "../../components/ui";

function cell(value: string | undefined): string {
  return value?.trim() ? value : "待确认";
}

export default function ComparePage() {
  const router = useRouter();
  const ids = (router.params.ids ?? "").split(",").map((item) => decodeURIComponent(item)).filter(Boolean).slice(0, 2);
  const rows = ids.map((id) => findBrandEntry(id)).filter((item) => item !== undefined);

  if (rows.length !== 2) {
    return (
      <View className="page">
        <Empty title="需要两支已核实的豆" body="回到豆单各选一支。没有名字的位置不会拿来对比。" />
      </View>
    );
  }

  const [left, right] = rows;
  const lines: Array<[string, string, string]> = [
    ["类型", left.kind === "blend" ? "拼配" : left.kind === "single" ? "单品" : "盲盒", right.kind === "blend" ? "拼配" : right.kind === "single" ? "单品" : "盲盒"],
    ["状态", left.source === "official-menu" ? "官方菜单" : "选品中", right.source === "official-menu" ? "官方菜单" : "选品中"],
    ["烘焙度", cell(left.roastLabel), cell(right.roastLabel)],
    ["产地", cell(left.origin), cell(right.origin)],
    ["处理法", cell(left.process), cell(right.process)],
    ["风味", left.flavors.length ? left.flavors.join("、") : "待确认", right.flavors.length ? right.flavors.join("、") : "待确认"],
    ["价格", left.officialPrices?.length ? left.officialPrices.map((price) => `${price.label} ${officialPriceText(price)}`).join("，") : "未定价", right.officialPrices?.length ? right.officialPrices.map((price) => `${price.label} ${officialPriceText(price)}`).join("，") : "未定价"],
  ];

  return (
    <View className="page">
      <Text className="eyebrow">对比</Text>
      <Text className="page-title">{left.name}</Text>
      <Text className="muted">对照 {right.name}</Text>
      <Text className="warning">这里比的是已公开资料。店铺是否可买、库存和应付金额，以各自详情和结算报价为准。</Text>
      {lines.map(([label, a, b]) => (
        <View className="compare-row" key={label}>
          <Text className="field-label">{label}</Text>
          <View className="compare-values">
            <Text className="compare-value">{a}</Text>
            <Text className="muted">{b}</Text>
          </View>
        </View>
      ))}
      <Text className="muted">对比页不能直接下单。</Text>
      <Text className="text-link" onClick={() => Taro.navigateBack()}>返回豆单</Text>
    </View>
  );
}
