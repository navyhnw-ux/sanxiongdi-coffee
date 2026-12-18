import { Text, View } from "@tarojs/components";
import { PageHeading } from "../../components/ui";

export default function PrivacyPage() {
  return (
    <View className="page">
      <PageHeading kicker="隐私" title="隐私说明" />
      <Text className="prose">
        正式隐私指引要等小程序主体确定后由账号管理员填写。预览登录只在本机保存会话和购物袋，不连接工作室数据库。
      </Text>
    </View>
  );
}
