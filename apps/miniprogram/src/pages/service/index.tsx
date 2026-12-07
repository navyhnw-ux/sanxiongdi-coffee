import { Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";

export default function ServicePage() {
  const router = useRouter();
  const wholesale = router.params.topic === "b2b";
  return (
    <View className="page">
      <Text className="eyebrow">{wholesale ? "批发" : "售后"}</Text>
      <Text className="page-title">{wholesale ? "批发与定制拼配" : "订单售后"}</Text>
      {wholesale ? (
        <>
          <Text className="prose">可以咨询门店用豆、样品和交付周期。这里不展示拼配配方，也不显示专属价格。专属价只有服务端对已开通的账号报价之后才成立。</Text>
          <Text className="warning">申请接口还没有开通，所以这里不能提交申请，也不会显示提交成功。</Text>
          <Text className="muted">开通后需要的资料只有场景、萃取设备、月用量和收货城市。不要在备注里写配方或配比。</Text>
        </>
      ) : (
        <>
          <Text className="prose">待商家确认的订单可以在订单详情里取消。取消会走服务端，重复点击不会另外造一笔退款。</Text>
          <Text className="prose">微信支付没有开通，所以没有在线支付，也没有在线退款。已经发货的进度只看物流里的承运商和运单号。</Text>
          <Text className="warning">到店自提还没有单独入口。商家如果安排自提，以订单状态为准，这里不能替你确认取货。</Text>
        </>
      )}
      <View className="menu-row" onClick={() => Taro.switchTab({ url: "/pages/orders/index" })}>
        <Text>查看订单</Text>
        <Text className="chev">›</Text>
      </View>
      <View className="menu-row" onClick={() => Taro.navigateTo({ url: "/pages/trace/index" })}>
        <Text>扫码查看批次</Text>
        <Text className="chev">›</Text>
      </View>
    </View>
  );
}
