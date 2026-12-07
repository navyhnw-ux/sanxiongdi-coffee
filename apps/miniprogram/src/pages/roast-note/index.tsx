import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { PageHeading } from "../../components/ui";
import { DRINK_GUIDANCE } from "../../domain/brand-shelf";

export default function RoastNotePage() {
  return (
    <View className="page">
      <PageHeading kicker="烘焙" title="小批次，慢慢喝。" body="这里只说明饮用建议。没有烘焙曲线、温度或排产。" />
      <Text className="prose">{DRINK_GUIDANCE}</Text>
      <Text className="muted">具体一支豆的烘焙度，只在它的资料里已经写明时才显示。没有写的，详情页会标成待确认。</Text>
      <View className="menu-row" onClick={() => Taro.switchTab({ url: "/pages/catalog/index" })}>
        <Text>去豆单看烘焙度</Text>
        <Text className="chev">›</Text>
      </View>
    </View>
  );
}
