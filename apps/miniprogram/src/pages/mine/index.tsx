import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useRef, useState } from "react";
import { ApiError, api } from "../../services/api";
import { b2bNotice } from "../../domain/commerce-guards";
import { clearSession, loadSession, saveSession, type MpAccount, type MpSession } from "../../services/session";
import { loginWithWxCode } from "../../services/wx-login";

const links = [
  ["/pages/address/index", "收货地址"],
  ["/pages/cart/index", "购物袋"],
  ["/pages/service/index", "客服"],
  ["/pages/privacy/index", "隐私说明"],
  ["/pages/workspace/index", "经营工作台（员工）"],
] as const;

export default function MinePage() {
  const [session, setSession] = useState<MpSession | null>(null);
  const [subject, setSubject] = useState("preview-guest");
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const action = useRef(false);

  useDidShow(() => {
    if (action.current) return;
    const current = loadSession();
    setSession(current);
    if (!current) return;
    void api<{ account: MpAccount }>("/api/mp/v1/me")
      .then(({ account }) => {
        const saved = loadSession();
        if (!action.current && saved?.account.id === account.id) {
          const updated = { ...saved, account };
          saveSession(updated);
          setSession(updated);
          setNotice("");
        }
      })
      .catch((cause: unknown) => {
        if (action.current) return;
        if (cause instanceof ApiError && ["UNAUTHENTICATED", "SESSION_EXPIRED"].includes(cause.code)) {
          const saved = loadSession();
          if (!saved) {
            setSession(null);
            setError("登录已失效，请重新登录。");
          } else {
            setNotice("会话暂未恢复，可切换页面后重试。");
          }
        } else {
          setNotice("暂时无法确认登录状态，请检查网络后重试。");
        }
      });
  });

  async function signIn() {
    if (action.current) return;
    action.current = true;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      if (TARO_APP_LOCAL_PREVIEW_LOGIN) {
        const result = await api<MpSession>("/api/mp/v1/auth/preview-login", {
          method: "POST", auth: false,
          data: { previewSubject: subject.trim(), nickname: nickname.trim() || undefined },
        });
        saveSession(result);
        setSession(result);
      } else {
        setSession(await loginWithWxCode());
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "登录失败，请稍后重试");
    } finally {
      action.current = false;
      setLoading(false);
    }
  }

  async function logout() {
    if (action.current) return;
    action.current = true;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      await api("/api/mp/v1/auth/logout", { method: "POST" });
    } catch {
      setNotice("已退出此设备。暂时无法确认云端会话是否已撤销。");
    } finally {
      clearSession();
      setSession(null);
      action.current = false;
      setLoading(false);
    }
  }

  return (
    <View className="page">
      <Text className="kicker">我的</Text>
      <Text className="wordmark">{session ? session.account.nickname || "消费者" : "未登录"}</Text>
      <Text className="muted">
        {session ? (session.account.preview ? "本机预览账号" : "已通过微信登录") : "无需登录即可浏览，登录后可管理地址和订单。"}
      </Text>
      {!session ? (
        <View>
          {TARO_APP_LOCAL_PREVIEW_LOGIN ? (
            <>
              <Input className="input" value={subject} placeholder="本机测试身份" onInput={(event) => setSubject(event.detail.value)} />
              <Input className="input" value={nickname} placeholder="昵称，选填" onInput={(event) => setNickname(event.detail.value)} />
            </>
          ) : null}
          {TARO_APP_LOCAL_PREVIEW_LOGIN || process.env.TARO_ENV === "weapp" ? (
            <Button className="btn" disabled={loading} loading={loading} onClick={() => void signIn()}>
              {loading ? "登录中" : TARO_APP_LOCAL_PREVIEW_LOGIN ? "本机预览登录" : "微信一键登录"}
            </Button>
          ) : (
            <Text className="muted">请在微信小程序中登录。</Text>
          )}
        </View>
      ) : null}
      {session && b2bNotice(session.account.b2bStatus) ? <Text className="warning">{b2bNotice(session.account.b2bStatus)}</Text> : null}
      {notice ? <Text className="muted">{notice}</Text> : null}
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
        <Button className="btn-secondary" disabled={loading} loading={loading} onClick={() => void logout()}>
          {loading ? "正在退出" : "退出登录"}
        </Button>
      ) : null}
    </View>
  );
}

