import { Text, View } from "@tarojs/components";

export default function ServicePage() {
  return (
    <View className="page">
      <Text className="page-title">客服</Text>
      <Text className="prose">客服方式尚未配置。订单提交后由商家线下确认，这里不提供在线支付或退款。</Text>
    </View>
  );
}
