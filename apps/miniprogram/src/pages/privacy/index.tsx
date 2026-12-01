import { Text, View } from "@tarojs/components";

export default function PrivacyPage() {
  return (
    <View className="page">
      <Text className="h1">隐私说明</Text>
      <View className="card">
        <Text>
          这是预览占位。正式隐私保护指引要等小程序主体、备案和服务类目确定后，由账号管理员填写。
        </Text>
      </View>
      <View className="card">
        <Text>预览登录会在本机保存会话和购物车。小程序不连接 Supabase，也不在客户端保存 AppSecret。</Text>
      </View>
      <View className="card">
        <Text>收货地址和订单只发给三兄弟自己的接口，用来履约。当前预览数据在服务进程内存里，重启后会消失。</Text>
      </View>
    </View>
  );
}
