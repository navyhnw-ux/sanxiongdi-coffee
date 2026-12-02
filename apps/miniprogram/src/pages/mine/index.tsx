import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { api } from "../../services/api";
import { clearSession, loadSession, saveSession, type MpSession } from "../../services/session";
import { loginWithWxCode } from "../../services/wx-login";

const links = [
  ["/pages/address/index", "收货地址"],
  ["/pages/cart/index", "购物袋"],
  ["/pages/service/index", "客服"],
  ["/pages/privacy/index", "隐私说明"],
] as const;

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
      setError(cause instanceof Error ? cause.message : "开发预览登录失败");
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
      <Text className="kicker">我的</Text>
      <Text className="wordmark">{session ? session.account.nickname || "消费者" : "未登录"}</Text>
      <Text className="muted">{session ? (session.account.preview ? "预览登录" : "微信登录") : "首页和商城可以先看 · 开发预览登录仅供测试"}</Text>
      {!session ? (
        <View>
          <Input className="input" value={subject} placeholder="预览身份" onInput={(event) => setSubject(event.detail.value)} />
          <Input className="input" value={nickname} placeholder="昵称，选填" onInput={(event) => setNickname(event.detail.value)} />
          <Button className="btn" {...(loading ? { disabled: true, loading: true } : {})} onClick={() => void previewLogin()}>
            {loading ? "登录中" : "预览登录"}
          </Button>
          <Text
            className="text-link"
            onClick={() => {
              void loginWithWxCode()
                .then(setSession)
                .catch((cause: unknown) => {
                  setError(cause instanceof Error ? cause.message : "微信登录失败");
                });
            }}
          >
            微信登录
          </Text>
        </View>
      ) : null}
      {error ? <Text className="error">{error}</Text> : null}
      <View>
        {links.map(([url, label]) => (
          <View className="menu-row" key={url} onClick={() => Taro.navigateTo({ url })}>
            <Text>{label}</Text>
            <Text className="chev">›</Text>
          </View>
        ))}
      </View>
      {session ? (
        <Text className="text-link" onClick={() => void logout()}>
          退出登录
        </Text>
      ) : null}
    </View>
  );
}
