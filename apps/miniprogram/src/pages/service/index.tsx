import { Text, View } from "@tarojs/components";
import { Empty } from "../../components/ui";

export default function ServicePage() {
  return (
    <View className="page">
      <Text className="h1">客服</Text>
      <Empty
        title="客服方式尚未配置"
        body="V1 不提供微信支付、在线退款和积分。订单提交后由商家线下确认。电话、微信客服或企业微信入口需要账号主体确定后再接。"
      />
    </View>
  );
}
