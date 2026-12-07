import { Text, View } from "@tarojs/components";
import Taro, { useDidShow, useRouter } from "@tarojs/taro";
import { useState } from "react";
import { PageHeading } from "../../components/ui";
import { b2bNotice } from "../../domain/commerce-guards";
import { api } from "../../services/api";
import { loadSession, type MpAccount } from "../../services/session";

export default function ServicePage() {
  const router = useRouter();
  const wholesale = router.params.topic === "b2b";
  const [account, setAccount] = useState<MpAccount | null>(loadSession()?.account ?? null);
  const [error, setError] = useState("");

  useDidShow(() => {
    if (!wholesale) return;
    const session = loadSession();
    setAccount(session?.account ?? null);
    if (!session) return;
    void api<{ account: MpAccount }>("/api/mp/v1/me")
      .then((value) => setAccount(value.account))
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "暂时无法核对账号身份");
      });
  });

  const notice = b2bNotice(account?.b2bStatus);

  return (
    <View className="page">
      <PageHeading
        kicker={wholesale ? "咖啡店" : "售后"}
        title={wholesale ? "采购与定制" : "订单售后"}
        body={wholesale ? "身份和价格都由服务端核对。这里不列配方，也不显示专属价。" : undefined}
      />
      {wholesale ? (
        <>
          {!account ? <Text className="warning">还没有登录。登录后才会向服务端核对是不是批发账号。</Text> : null}
          {notice ? <Text className="prose">{notice}</Text> : <Text className="prose">当前没有批发资格。零售菜单价不会变成你的采购价。</Text>}
          {error ? <Text className="error">{error}</Text> : null}
          <Text className="muted">申请接口未开通，不能在这里提交，也不会出现提交成功。</Text>
          {!account ? (
            <View className="menu-row" onClick={() => Taro.switchTab({ url: "/pages/mine/index" })}>
              <Text>去登录</Text>
              <Text className="chev">›</Text>
            </View>
          ) : null}
          <View className="menu-row" onClick={() => Taro.switchTab({ url: "/pages/orders/index" })}>
            <Text>已有订单</Text>
            <Text className="chev">›</Text>
          </View>
        </>
      ) : (
        <>
          <Text className="prose">待商家确认时可以在订单里取消。取消结果以服务端为准。</Text>
          <Text className="prose">支付取消、超时或失败都不是支付成功。退款只在服务端返回退款状态时出现，这里不能发起退款。</Text>
          <Text className="warning">到店自提没有确认按钮。发货以后只看物流记录。</Text>
        </>
      )}
      <View className="menu-row" onClick={() => Taro.navigateTo({ url: "/pages/trace/index" })}>
        <Text>扫码查看批次</Text>
        <Text className="chev">›</Text>
      </View>
    </View>
  );
}
