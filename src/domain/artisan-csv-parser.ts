import { err, ok, type Result } from "./result";
import type { RoastEvent, RoastSample } from "./types";
import {
  detectDelimiter,
  parseNumberLoose,
  parseTimeToSeconds,
  splitCsvLine,
} from "./csv-utils";
import { normalizeTemperature } from "./roast-metrics";

export const ARTISAN_CSV_PARSER_NAME = "artisan-csv";
export const ARTISAN_CSV_PARSER_VERSION = "artisan-csv-v1";

export type ArtisanParseMeta = {
  dateLabel: string | null;
  unit: "C" | "F";
  headerEvents: Partial<Record<RoastEvent["type"], number>>;
};

export type ArtisanParseResult = {
  parserName: typeof ARTISAN_CSV_PARSER_NAME;
  parserVersion: typeof ARTISAN_CSV_PARSER_VERSION;
  meta: ArtisanParseMeta;
  samples: RoastSample[];
  importedEvents: RoastEvent[];
  totalSourceRows: number;
  excludedRowCount: number;
  exclusionReasons: Record<string, number>;
};

function mapEventLabel(label: string): RoastEvent["type"] | null {
  const t = label.trim().toLowerCase();
  if (!t) return null;
  if (t === "charge" || t === "入豆") return "charge";
  if (t === "tp" || t === "turning point" || t === "转点") return "tp";
  if (t === "drye" || t === "dry" || t === "yellow" || t === "转黄") return "yellow";
  if (t === "fcs" || t === "fc" || t === "一爆开始") return "fcs";
  if (t === "fce" || t === "一爆结束") return "fce";
  if (t === "drop" || t === "下豆") return "drop";
  return null;
}

function parseMetaLine(line: string): ArtisanParseMeta {
  const meta: ArtisanParseMeta = {
    dateLabel: null,
    unit: "C",
    headerEvents: {},
  };
  const parts = line.split(/\t|;|,/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const [k, ...rest] = part.split(":");
    if (!k || rest.length === 0) continue;
    const key = k.trim();
    const value = rest.join(":").trim();
    if (key.toLowerCase() === "date") meta.dateLabel = value;
    if (key.toLowerCase() === "unit") {
      meta.unit = value.toUpperCase().startsWith("F") ? "F" : "C";
    }
    const ev = mapEventLabel(key);
    if (ev) {
      const sec = parseTimeToSeconds(value);
      if (sec !== null) meta.headerEvents[ev] = sec;
    }
  }
  return meta;
}

function findHeaderIndex(lines: string[]): number {
  for (let i = 0; i < Math.min(lines.length, 8); i += 1) {
    const lower = lines[i]!.toLowerCase();
    if (
      (lower.includes("time1") || lower.includes("time2") || lower.includes("time")) &&
      (lower.includes("bt") || lower.includes("et"))
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * 解析 Artisan「File → Export → Artisan CSV」风格文件（制表符为主）。
 * Time2 优先（Charge 起算）；缺失时回退 Time1。
 */
export function parseArtisanCsv(text: string): Result<ArtisanParseResult> {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return err("INSUFFICIENT_DATA", "Artisan CSV 行数不足");
  }

  const headerIdx = findHeaderIndex(lines);
  if (headerIdx < 0) {
    return err("INVALID_INPUT", "未识别到 Artisan CSV 表头（Time1/Time2/BT/ET）");
  }

  const meta =
    headerIdx > 0 ? parseMetaLine(lines[0]!) : { dateLabel: null, unit: "C" as const, headerEvents: {} };

  const delimiter = detectDelimiter(lines[headerIdx]!);
  const headers = splitCsvLine(lines[headerIdx]!, delimiter).map((h) =>
    h.trim().toLowerCase(),
  );
  const col = (name: string) => headers.indexOf(name);
  const time2 = col("time2");
  const time1 = col("time1");
  const timeCol = col("time");
  const btCol = col("bt");
  const etCol = col("et");
  const eventCol = col("event");

  if (btCol < 0 && etCol < 0) {
    return err("INVALID_INPUT", "缺少 BT/ET 列");
  }
  if (time2 < 0 && time1 < 0 && timeCol < 0) {
    return err("INVALID_INPUT", "缺少时间列（Time1/Time2/Time）");
  }

  const samples: RoastSample[] = [];
  const rowEvents: RoastEvent[] = [];
  const exclusionReasons: Record<string, number> = {};
  let excludedRowCount = 0;
  const bump = (reason: string) => {
    exclusionReasons[reason] = (exclusionReasons[reason] ?? 0) + 1;
    excludedRowCount += 1;
  };

  for (let i = headerIdx + 1; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]!, delimiter);
    const sourceRow = i + 1;
    // Artisan：有 Time2 时仅采纳 Charge 起算行；Charge 前 Time2 为空则跳过（不混入 Time1）
    let timeRaw = "";
    if (time2 >= 0) {
      timeRaw = (cells[time2] ?? "").trim();
      if (!timeRaw) {
        bump("pre_charge_skipped");
        continue;
      }
    } else if (time1 >= 0) {
      timeRaw = cells[time1] ?? "";
    } else if (timeCol >= 0) {
      timeRaw = cells[timeCol] ?? "";
    }
    const tSeconds = parseTimeToSeconds(timeRaw);
    if (tSeconds === null) {
      bump("invalid_time");
      continue;
    }
    const btRaw = btCol >= 0 ? parseNumberLoose(cells[btCol] ?? "") : null;
    const etRaw = etCol >= 0 ? parseNumberLoose(cells[etCol] ?? "") : null;
    if (btRaw === null && etRaw === null) {
      bump("missing_temps");
      continue;
    }

    const btC =
      btRaw === null ? null : normalizeTemperature(btRaw, meta.unit);
    const etC =
      etRaw === null ? null : normalizeTemperature(etRaw, meta.unit);

    samples.push({
      tSeconds,
      btC,
      etC,
      sourceRow,
      qualityFlags: [
        ...(btC === null ? (["missing_bt"] as const) : []),
        ...(etC === null ? (["missing_et"] as const) : []),
        ...(meta.unit === "F" ? (["unit_uncertain"] as const) : []),
      ],
    });

    if (eventCol >= 0) {
      const mapped = mapEventLabel(cells[eventCol] ?? "");
      if (mapped) {
        rowEvents.push({
          type: mapped,
          tSeconds,
          temperatureC: btC,
          source: "imported",
        });
      }
    }
  }

  if (!samples.length) {
    return err("INSUFFICIENT_DATA", "未能解析出有效采样行", {
      exclusionReasons,
    });
  }

  const importedEvents: RoastEvent[] = [...rowEvents];
  for (const [type, tSeconds] of Object.entries(meta.headerEvents) as Array<
    [RoastEvent["type"], number]
  >) {
    if (!importedEvents.some((e) => e.type === type)) {
      const nearest = samples.reduce((best, s) =>
        Math.abs(s.tSeconds - tSeconds) < Math.abs(best.tSeconds - tSeconds)
          ? s
          : best,
      );
      importedEvents.push({
        type,
        tSeconds,
        temperatureC: nearest.btC,
        source: "imported",
      });
    }
  }

  return ok({
    parserName: ARTISAN_CSV_PARSER_NAME,
    parserVersion: ARTISAN_CSV_PARSER_VERSION,
    meta: { ...meta, unit: "C" }, // 样本已归一到 C
    samples,
    importedEvents,
    totalSourceRows: lines.length - headerIdx - 1,
    excludedRowCount,
    exclusionReasons,
  });
}

export function looksLikeArtisanCsv(text: string): boolean {
  const head = text.slice(0, 800).toLowerCase();
  return (
    (head.includes("time1") && head.includes("time2") && head.includes("bt")) ||
    (head.includes("unit:") && head.includes("charge:"))
  );
}
