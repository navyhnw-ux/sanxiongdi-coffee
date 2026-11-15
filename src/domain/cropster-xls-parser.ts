import * as XLSX from "xlsx";
import { err, ok, type Result } from "./result";
import type { RoastEvent, RoastSample } from "./types";
import { normalizeTemperature } from "./roast-metrics";

/**
 * Cropster 烘焙 Excel（.xls）导入。
 * 结构依据公开资料（Cropster 导出名变更 Issue / 多语言表名）：
 * - 曲线工作表名含 Bean temperature / Bean temp. → BT
 * - Exhaust temperature / Exhaust temp. → ET（作 ET，非 Ambient）
 * - 每表两列：Time、温度值；首行可能标注 FAHRENHEIT / Celsius
 *
 * 未复制 Artisan GPL 实现；列映射若无法匹配则返回业务错误，不假装已验证。
 */

export const CROPSTER_XLS_PARSER_NAME = "cropster-xls";
export const CROPSTER_XLS_PARSER_VERSION = "cropster-xls-v1-unverified-fixture";

const BT_SHEET_HINTS = [
  "curve - bean temperature",
  "curve - bean temp.",
  "曲线 - 豆温",
  "kurve - bohnentemperatur",
  "kurve - bohnentemp.",
];

const ET_SHEET_HINTS = [
  "curve - exhaust temperature",
  "curve - exhaust temp.",
  "曲线 - 排风",
  "kurve - ablufttemperatur",
  "kurve - ablufttemp.",
];

const EVENT_SHEET_HINTS = ["events", "事件", "event"];

function normalizeSheetName(name: string): string {
  return name.trim().toLowerCase();
}

function matchHint(name: string, hints: string[]): boolean {
  const n = normalizeSheetName(name);
  return hints.some((h) => n === h || n.includes(h.replace(/^curve - /, "")));
}

function detectUnitFromSheet(rows: unknown[][]): "C" | "F" {
  for (let i = 0; i < Math.min(rows.length, 3); i += 1) {
    const cell = String(rows[i]?.[0] ?? "").toUpperCase();
    if (cell.includes("FAHRENHEIT") || cell === "F") return "F";
    if (cell.includes("CELSIUS") || cell === "C") return "C";
  }
  return "C";
}

function parseTimeCell(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    // Cropster 常见：Excel 时间小数日，或秒数
    if (value >= 0 && value < 2) {
      // 一天内的小数 → 秒
      return value * 24 * 3600;
    }
    return value;
  }
  const s = String(value ?? "").trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const m = s.match(/^(\d+):(\d{2})(?::(\d{2}(?:\.\d+)?))?$/);
  if (m) {
    const mm = Number(m[1]);
    const ss = Number(m[2]);
    const frac = m[3] ? Number(m[3]) : 0;
    return mm * 60 + ss + (Number.isFinite(frac) ? frac : 0);
  }
  return null;
}

function parseTempCell(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const s = String(value ?? "").trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function extractCurveSeries(
  sheet: XLSX.WorkSheet,
): Result<{ unit: "C" | "F"; points: Array<{ t: number; temp: number }> }> {
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: true,
  }) as unknown[][];
  if (!rows.length) return err("INSUFFICIENT_DATA", "曲线工作表为空");

  const unit = detectUnitFromSheet(rows);
  const points: Array<{ t: number; temp: number }> = [];
  let start = 0;
  const first = String(rows[0]?.[0] ?? "").toUpperCase();
  if (
    first.includes("FAHRENHEIT") ||
    first.includes("CELSIUS") ||
    first === "C" ||
    first === "F"
  ) {
    start = 1;
  }
  // 跳过表头 Time / Value
  if (start < rows.length) {
    const h0 = String(rows[start]?.[0] ?? "").toLowerCase();
    if (h0.includes("time") || h0.includes("时间")) start += 1;
  }

  for (let i = start; i < rows.length; i += 1) {
    const row = rows[i]!;
    const t = parseTimeCell(row[0]);
    const temp = parseTempCell(row[1]);
    if (t === null || temp === null) continue;
    points.push({ t, temp });
  }
  if (points.length < 2) {
    return err(
      "INSUFFICIENT_DATA",
      "曲线点数不足：未能从 Time/温度列解析出有效序列（请确认表名与列结构）",
    );
  }
  return ok({ unit, points });
}

function mapEventLabel(label: string): RoastEvent["type"] | null {
  const t = label.trim().toLowerCase();
  if (!t) return null;
  if (t.includes("charge") || t.includes("入豆")) return "charge";
  if (t.includes("yellow") || t.includes("dry") || t.includes("转黄"))
    return "yellow";
  if (t.includes("first crack") || t === "fc" || t.includes("fcs") || t.includes("一爆"))
    return "fcs";
  if (t.includes("drop") || t.includes("下豆")) return "drop";
  if (t.includes("turning") || t === "tp") return "tp";
  return null;
}

function extractEvents(sheet: XLSX.WorkSheet | null): RoastEvent[] {
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: true,
  }) as unknown[][];
  const events: RoastEvent[] = [];
  for (const row of rows) {
    const label = String(row[0] ?? "");
    const type = mapEventLabel(label);
    if (!type) continue;
    const t = parseTimeCell(row[1]);
    if (t === null) continue;
    events.push({ type, tSeconds: t, source: "imported" });
  }
  return events;
}

export type CropsterParseResult = {
  parserName: typeof CROPSTER_XLS_PARSER_NAME;
  parserVersion: typeof CROPSTER_XLS_PARSER_VERSION;
  samples: RoastSample[];
  importedEvents: RoastEvent[];
  totalSourceRows: number;
  excludedRowCount: number;
  exclusionReasons: Record<string, number>;
  sheetNames: string[];
  notes: string[];
};

/**
 * @param data ArrayBuffer / Buffer / Uint8Array of .xls/.xlsx
 */
export function parseCropsterXls(data: ArrayBuffer | Buffer | Uint8Array): Result<CropsterParseResult> {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(data, { type: "array", cellDates: false });
  } catch {
    return err(
      "INVALID_INPUT",
      "无法解析 Excel 文件：请确认是 Cropster 导出的 .xls/.xlsx，且文件未损坏",
    );
  }

  const sheetNames = workbook.SheetNames;
  if (!sheetNames.length) {
    return err("INSUFFICIENT_DATA", "工作簿无工作表");
  }

  const btName = sheetNames.find((n) => matchHint(n, BT_SHEET_HINTS));
  const etName = sheetNames.find((n) => matchHint(n, ET_SHEET_HINTS));
  const eventName = sheetNames.find((n) => matchHint(n, EVENT_SHEET_HINTS));

  if (!btName) {
    return err(
      "INVALID_INPUT",
      `未找到豆温曲线表（期望名称含「Curve - Bean temperature」等）。现有表：${sheetNames.join("、")}`,
    );
  }

  const btSeries = extractCurveSeries(workbook.Sheets[btName]!);
  if (!btSeries.ok) return btSeries;

  let etSeries: { unit: "C" | "F"; points: Array<{ t: number; temp: number }> } | null =
    null;
  const notes: string[] = [
    "Cropster 表名/列映射依据公开导出名与社区反馈；未宣称已用真实 Cropster 账号样例验证。",
  ];
  if (etName) {
    const parsedEt = extractCurveSeries(workbook.Sheets[etName]!);
    if (parsedEt.ok) etSeries = parsedEt.value;
    else notes.push(`排风温度表解析跳过：${parsedEt.error.message}`);
  } else {
    notes.push("未找到排风温度表；ET 将为空");
  }

  const etByT = new Map<number, number>();
  if (etSeries) {
    for (const p of etSeries.points) {
      const temp =
        etSeries.unit === "C" ? p.temp : normalizeTemperature(p.temp, "F");
      etByT.set(Number(p.t.toFixed(3)), temp);
    }
  }

  const samples: RoastSample[] = [];
  let excluded = 0;
  const exclusionReasons: Record<string, number> = {};
  for (let i = 0; i < btSeries.value.points.length; i += 1) {
    const p = btSeries.value.points[i]!;
    const bt =
      btSeries.value.unit === "C" ? p.temp : normalizeTemperature(p.temp, "F");
    if (!Number.isFinite(bt)) {
      excluded += 1;
      exclusionReasons.invalid_bt = (exclusionReasons.invalid_bt ?? 0) + 1;
      continue;
    }
    const key = Number(p.t.toFixed(3));
    let etC = etByT.get(key) ?? null;
    if (etC === null && etSeries) {
      // 最近邻
      let best: number | null = null;
      let bestD = Infinity;
      for (const [t, v] of etByT) {
        const d = Math.abs(t - key);
        if (d < bestD) {
          bestD = d;
          best = v;
        }
      }
      if (best != null && bestD <= 2) etC = best;
    }
    samples.push({
      tSeconds: p.t,
      btC: bt,
      etC,
      sourceRow: i + 1,
      qualityFlags: [],
    });
  }

  if (samples.length < 2) {
    return err("INSUFFICIENT_DATA", "有效采样点不足，无法导入曲线");
  }

  const importedEvents = extractEvents(
    eventName ? workbook.Sheets[eventName]! : null,
  );

  return ok({
    parserName: CROPSTER_XLS_PARSER_NAME,
    parserVersion: CROPSTER_XLS_PARSER_VERSION,
    samples,
    importedEvents,
    totalSourceRows: btSeries.value.points.length,
    excludedRowCount: excluded,
    exclusionReasons,
    sheetNames,
    notes,
  });
}
