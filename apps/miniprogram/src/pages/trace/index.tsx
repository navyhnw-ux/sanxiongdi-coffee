import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useCallback, useEffect, useRef, useState } from "react";
import { DemoBadge, Empty } from "../../components/ui";
import { api } from "../../services/api";

type TraceEvent = {
  stage: string;
  title: string;
  occurredAt?: string | null;
  location?: string | null;
  note?: string | null;
};

type PublicTrace = {
  productName?: string;
  lotCode?: string;
  packedAt?: string | null;
  events: TraceEvent[];
};

function readCode(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  const scene = value.match(/[?&]scene=([^&#]+)/)?.[1];
  const code = value.match(/[?&]code=([^&#]+)/)?.[1];
  const candidate = scene || code || value;
  try {
    return decodeURIComponent(candidate).replace(/^.*(?:scene|code)=/, "").trim();
  } catch {
    return candidate.trim();
  }
}

export default function TracePage() {
  const router = useRouter();
  const [input, setInput] = useState(router.params.code || router.params.scene || "");
  const [trace, setTrace] = useState<PublicTrace | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const requestId = useRef(0);

  const lookup = useCallback(async (raw: string) => {
    const id = ++requestId.current;
    const code = readCode(raw);
    setTrace(null);
    if (!/^[A-Za-z0-9_-]{22,32}$/.test(code)) {
      setLoading(false);
      setError(code ? "追溯码格式有误，请核对包装或重新扫码。" : "请扫描包装上的追溯二维码，或输入追溯码。");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result = await api<PublicTrace>(`/api/mp/v1/trace/${encodeURIComponent(code)}`, { auth: false });
      if (id === requestId.current) setTrace(result);
    } catch (cause) {
      if (id === requestId.current) {
        setError(cause instanceof Error ? cause.message : "暂时无法读取这份咖啡档案");
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = router.params.code || router.params.scene;
    if (initial) {
      setInput(readCode(initial));
      void lookup(initial);
    }
    return () => { requestId.current += 1; };
  }, [lookup, router.params.code, router.params.scene]);

  async function scan() {
    try {
      const result = await Taro.scanCode({ onlyFromCamera: true });
      const code = readCode(result.result || "");
      setInput(code);
      await lookup(code);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "未能读取二维码，请重试。");
    }
  }

  return (
    <View className="page trace-page">
      <DemoBadge label="BEAN JOURNEY · TRACEABILITY" />
      <Text className="h1">一袋咖啡的旅程</Text>
      <Text className="prose">扫描包装上的专属二维码，查看这批咖啡已经核实并公开的记录。没有记录的环节会如实标注，不以推测补全。</Text>
      <View className="trace-hero">
        <Text className="trace-code-label">COFFEE TRACE CODE</Text>
        <Input className="input" value={input} placeholder="输入包装追溯码" onInput={(event) => setInput(event.detail.value)} />
        <Button className="btn trace-action-button" loading={loading} disabled={loading} onClick={() => void scan()}>打开相机扫码</Button>
        <Button className="btn-secondary" loading={loading} disabled={loading} onClick={() => void lookup(input)}>查询咖啡档案</Button>
      </View>
      {error ? <View className="trace-record"><Text className="error">{error}</Text><Text className="muted">如果二维码来自测试包装，请确认该追溯码已由商家正式签发并发布。</Text></View> : null}
      {trace ? (
        <View className="trace-record">
          <Text className="trace-record-title">{trace.productName || "咖啡批次档案"}</Text>
          {trace.lotCode ? <Text className="muted">批次 {trace.lotCode}</Text> : null}
          {trace.packedAt ? <Text className="muted">包装日期 {trace.packedAt}</Text> : null}
          {trace.events.length === 0 ? <Empty title="暂未公开事件" body="这份档案尚无已审核发布的履历节点。" /> : trace.events.map((event, index) => (
            <View className="trace-event" key={`${event.stage}-${index}`}>
              <Text className="trace-event-name">{event.title}</Text>
              {event.occurredAt ? <Text className="muted">{event.occurredAt}</Text> : null}
              {event.location ? <Text className="muted">{event.location}</Text> : null}
              {event.note ? <Text className="trace-event-note">{event.note}</Text> : null}
            </View>
          ))}
        </View>
      ) : null}
      <Text className="muted">公开档案仅展示商家审核发布的信息，不包含内部库存、成本、订单或个人资料。</Text>
    </View>
  );
}
