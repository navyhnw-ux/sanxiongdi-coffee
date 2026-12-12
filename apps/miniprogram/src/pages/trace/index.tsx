import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useCallback, useEffect, useRef, useState } from "react";
import { Empty } from "../../components/ui";
import { readSceneToken } from "../../domain/scene-token";
import { buildTraceTimeline, type TraceStageView } from "../../domain/trace-timeline";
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

export default function TracePage() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [stages, setStages] = useState<TraceStageView[] | null>(null);
  const [extras, setExtras] = useState<TraceStageView["records"]>([]);
  const [heading, setHeading] = useState("");
  const [lotCode, setLotCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [openId, setOpenId] = useState("");
  const requestId = useRef(0);

  const lookup = useCallback(async (raw: string, routeStorefront?: string) => {
    const id = ++requestId.current;
    const parsed = readSceneToken(raw, routeStorefront);
    setStages(null);
    setExtras([]);
    setHeading("");
    setLotCode("");
    if (!parsed.ok) {
      setLoading(false);
      setError(parsed.reason);
      return;
    }
    setInput(raw);
    setLoading(true);
    setError("");
    try {
      const result = await api<PublicTrace>(`/api/mp/v1/trace/${encodeURIComponent(parsed.token)}`, { auth: false, storefront: parsed.storefront });
      if (id !== requestId.current) return;
      const timeline = buildTraceTimeline(result.events ?? []);
      setHeading(result.productName || "咖啡批次档案");
      setLotCode(result.lotCode ?? "");
      setStages(timeline.stages);
      setExtras(timeline.extras);
      setOpenId(timeline.stages.find((item) => item.state === "recorded")?.id ?? "");
    } catch (cause) {
      if (id === requestId.current) setError(cause instanceof Error ? cause.message : "暂时无法读取这份咖啡档案");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initial = router.params.code || router.params.scene;
    if (initial) void lookup(initial, router.params.storefront);
    return () => { requestId.current += 1; };
  }, [lookup, router.params.code, router.params.scene, router.params.storefront]);

  async function scan() {
    try {
      const result = await Taro.scanCode({ onlyFromCamera: true });
      await lookup(result.result || "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "未能读取二维码，请重试。");
    }
  }

  return (
    <View className="page trace-page">
      <Text className="eyebrow">溯源</Text>
      <Text className="h1">这一袋的记录</Text>
      <Text className="prose">只展示已经发布的产地、处理、运输、入库、烘焙、杯测、包装和发货。没有记录就写暂无记录。杯测分数、配方、配比、烘焙曲线和排产不会出现。</Text>
      <View className="trace-hero">
        <Text className="trace-code-label">短追溯码</Text>
        <Input className="input" value={input} placeholder="输入包装上的追溯码" onInput={(event) => setInput(event.detail.value)} />
        <Button className="btn" loading={loading} disabled={loading} onClick={() => void scan()}>打开相机扫码</Button>
        <Button className="btn-secondary" loading={loading} disabled={loading} onClick={() => void lookup(input, router.params.storefront)}>查询这份档案</Button>
      </View>
      {error ? <Text className="error">{error}</Text> : null}
      {heading ? <Text className="section-title">{heading}</Text> : null}
      {lotCode ? <Text className="muted">批次 {lotCode}</Text> : null}
      {stages?.map((stage) => (
        <View className="trace-event" key={stage.id} onClick={() => setOpenId((current) => current === stage.id ? "" : stage.id)}>
          <Text className="trace-event-name">{stage.title}</Text>
          <Text className={stage.state === "recorded" ? "muted" : "warning"}>{stage.state === "recorded" ? "已有记录" : stage.emptyLabel}</Text>
          {openId === stage.id && stage.state === "empty" ? <Text className="muted">暂无记录</Text> : null}
          {openId === stage.id && stage.records.map((record) => (
            <View key={`${stage.id}-${record.title}`}>
              <Text className="line-name">{record.title}</Text>
              {record.occurredAt ? <Text className="muted">{record.occurredAt}</Text> : null}
              {record.location ? <Text className="muted">{record.location}</Text> : null}
              {record.note ? <Text className="trace-event-note">{record.note}</Text> : null}
            </View>
          ))}
        </View>
      ))}
      {extras.length > 0 ? <Text className="section-title">其他已发布记录</Text> : null}
      {extras.map((record) => (
        <View className="trace-event" key={record.title}>
          <Text className="line-name">{record.title}</Text>
          {record.note ? <Text className="muted">{record.note}</Text> : null}
        </View>
      ))}
      {!loading && !stages && !error ? <Empty title="还没有查询" body="扫包装上的二维码，或输入短追溯码。" /> : null}
    </View>
  );
}
