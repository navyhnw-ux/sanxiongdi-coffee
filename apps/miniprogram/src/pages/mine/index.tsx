import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { api } from "../../services/api";
import { clearSession, loadSession, saveSession, type MpSession } from "../../services/session";
import { loginWithWxCode } from "../../services/wx-login";

export default function MinePage() {
  const [session, setSession] = useState<MpSession | null>(null);
  const [subject, setSubject] = useState("preview-guest");
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useDidShow(() => {
    setSession(loadSession());
  });

  async function previewLogin() {
    setLoading(true);
    setError("");
    try {
      const value = await api<MpSession>("/api/mp/v1/auth/preview-login", {
        method: "POST",
        auth: false,
        data: { previewSubject: subject.trim(), nickname: nickname.trim() || undefined },
      });
      saveSession(value);
      setSession(value);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "预览登录失败");
    } finally {
      setLoading(false);
    }
  }

  async function wxLogin() {
    setLoading(true);
    setError("");
    try {
      setSession(await loginWithWxCode());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "微信登录失败");
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    try {
      await api("/api/mp/v1/auth/logout", { method: "POST" });
    } catch {
      // 本地会话仍然清除。
    }
    clearSession();
    setSession(null);
  }

  return (
    <View className="page">
      <Text className="h1">我的</Text>
      {session ? (
        <View className="card">
          <Text className="card-title">{session.account.nickname || "消费者"}</Text>
          <Text className="muted">{session.account.preview ? "预览登录" : "微信登录"}</Text>
          <Text className="muted">消费者身份，不能进入工作室。</Text>
        </View>
      ) : (
        <View className="card">
          <Text className="card-title">未登录</Text>
          <Text className="muted">可以先看首页和商城。购物车结算需要登录。</Text>
          <Text className="field-label">预览身份</Text>
          <Input className="input" value={subject} onInput={(event) => setSubject(event.detail.value)} />
          <Text className="field-label">昵称，选填</Text>
          <Input className="input" value={nickname} onInput={(event) => setNickname(event.detail.value)} />
          <Button className="btn" {...(loading ? { disabled: true, loading: true } : {})} onClick={() => void previewLogin()}>
            {loading ? "登录中" : "预览登录"}
          </Button>
          <Button className="btn-secondary" {...(loading ? { disabled: true } : {})} onClick={() => void wxLogin()}>
            微信登录
          </Button>
          <Text className="muted">微信登录需要服务端配置 AppID。H5 预览请用上面的预览登录。</Text>
        </View>
      )}
      {error ? <Text className="error">{error}</Text> : null}
      <Button className="btn-quiet" onClick={() => Taro.navigateTo({ url: "/pages/address/index" })}>
        收货地址
      </Button>
      <Button className="btn-quiet" onClick={() => Taro.navigateTo({ url: "/pages/cart/index" })}>
        购物车
      </Button>
      <Button className="btn-quiet" onClick={() => Taro.navigateTo({ url: "/pages/service/index" })}>
        客服
      </Button>
      <Button className="btn-quiet" onClick={() => Taro.navigateTo({ url: "/pages/privacy/index" })}>
        隐私说明
      </Button>
      {session ? (
        <Button className="btn-secondary" onClick={() => void logout()}>
          退出登录
        </Button>
      ) : null}
    </View>
  );
}
