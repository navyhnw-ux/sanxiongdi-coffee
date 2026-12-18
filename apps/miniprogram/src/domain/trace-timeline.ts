export const TRACE_STAGES = [
  { id: "origin", title: "产地与采摘" },
  { id: "process", title: "生豆处理" },
  { id: "transit", title: "运输到货" },
  { id: "intake", title: "入库" },
  { id: "roast", title: "烘焙" },
  { id: "cupping", title: "杯测" },
  { id: "pack", title: "包装" },
  { id: "dispatch", title: "发货" },
] as const;

export type TraceStageId = (typeof TRACE_STAGES)[number]["id"];

export type TraceEventInput = {
  stage: string;
  title: string;
  occurredAt?: string | null;
  location?: string | null;
  note?: string | null;
};

export type TraceRecord = {
  title: string;
  occurredAt?: string;
  location?: string;
  note?: string;
};

export type TraceStageView = {
  id: TraceStageId;
  title: string;
  state: "recorded" | "empty";
  emptyLabel: "暂无记录";
  records: TraceRecord[];
};

const STAGE_CODE: Record<string, TraceStageId> = {
  harvest: "origin",
  picking: "origin",
  origin: "origin",
  processing: "process",
  process: "process",
  mill: "process",
  transit: "transit",
  port_arrival: "transit",
  arrival: "transit",
  intake: "intake",
  received: "intake",
  warehouse: "intake",
  roast: "roast",
  roasting: "roast",
  roasted: "roast",
  cupping: "cupping",
  cup: "cupping",
  packed: "pack",
  packaging: "pack",
  pack: "pack",
  dispatched: "dispatch",
  shipment: "dispatch",
  shipped: "dispatch",
};

const SENSITIVE = /配比|配方|组分|比例|曲线|排产|生豆代号|agtron|烘焙参数/i;
const SCORE = /杯测分|cupping\s*score|\bscore\b|\d+(?:\.\d+)?\s*分/i;

function clean(value: string | null | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const text = value.trim();
  if (!text || text.length > max) return undefined;
  return text;
}

export function redactTraceText(value: string | null | undefined, stage: TraceStageId | "extra"): string | undefined {
  const text = clean(value, 500);
  if (!text) return undefined;
  if (SENSITIVE.test(text)) return undefined;
  if (stage === "cupping" && SCORE.test(text)) return undefined;
  if (SCORE.test(text)) return undefined;
  return text;
}

function stageFromEvent(event: TraceEventInput): TraceStageId | "extra" {
  const code = event.stage.trim().toLowerCase();
  const mapped = STAGE_CODE[code];
  if (mapped) return mapped;
  const title = event.title;
  if (/采摘|产地/.test(title)) return "origin";
  if (/处理|水洗|日晒|蜜处理|湿刨/.test(title)) return "process";
  if (/运输|到货|港口|船/.test(title)) return "transit";
  if (/入库/.test(title)) return "intake";
  if (/烘焙/.test(title)) return "roast";
  if (/杯测/.test(title)) return "cupping";
  if (/包装/.test(title)) return "pack";
  if (/发货|物流/.test(title)) return "dispatch";
  return "extra";
}

export function buildTraceTimeline(events: readonly TraceEventInput[]): {
  stages: TraceStageView[];
  extras: TraceRecord[];
} {
  const grouped = new Map<TraceStageId, TraceRecord[]>();
  const extras: TraceRecord[] = [];
  for (const event of events) {
    const stage = stageFromEvent(event);
    const title = redactTraceText(event.title, stage);
    if (!title) continue;
    const record: TraceRecord = { title };
    const occurredAt = clean(event.occurredAt, 40);
    const location = redactTraceText(event.location, stage);
    const note = redactTraceText(event.note, stage);
    if (occurredAt) record.occurredAt = occurredAt;
    if (location) record.location = location;
    if (note) record.note = note;
    if (stage === "extra") extras.push(record);
    else {
      const list = grouped.get(stage) ?? [];
      list.push(record);
      grouped.set(stage, list);
    }
  }
  const stages = TRACE_STAGES.map((stage) => {
    const records = grouped.get(stage.id) ?? [];
    const view: TraceStageView = {
      id: stage.id,
      title: stage.title,
      state: records.length > 0 ? "recorded" : "empty",
      emptyLabel: "暂无记录",
      records,
    };
    return view;
  });
  return { stages, extras };
}
