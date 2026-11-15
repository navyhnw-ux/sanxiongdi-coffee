import { err, ok, type Result } from "./result";
import type { RoastSample } from "./types";
import {
  detectDelimiter,
  parseNumberLoose,
  parseTimeToSeconds,
  splitCsvLine,
} from "./csv-utils";
import { normalizeTemperature } from "./roast-metrics";

export const GENERIC_CSV_PARSER_NAME = "generic-csv";
export const GENERIC_CSV_PARSER_VERSION = "generic-csv-v1";

export type ColumnMapping = {
  time: string;
  bt?: string | null;
  et?: string | null;
  temperatureUnit: "C" | "F";
};

export type GenericParseResult = {
  parserName: typeof GENERIC_CSV_PARSER_NAME;
  parserVersion: typeof GENERIC_CSV_PARSER_VERSION;
  headers: string[];
  samples: RoastSample[];
  totalSourceRows: number;
  excludedRowCount: number;
  exclusionReasons: Record<string, number>;
};

export function previewCsvHeaders(text: string): Result<{
  headers: string[];
  delimiter: string;
  previewRows: string[][];
}> {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n").filter((l) => l.trim().length > 0);
  if (!lines.length) return err("INSUFFICIENT_DATA", "文件为空");
  const delimiter = detectDelimiter(lines[0]!);
  const headers = splitCsvLine(lines[0]!, delimiter);
  const previewRows = lines
    .slice(1, 6)
    .map((line) => splitCsvLine(line, delimiter));
  return ok({ headers, delimiter, previewRows });
}

export function parseGenericCsv(
  text: string,
  mapping: ColumnMapping,
): Result<GenericParseResult> {
  const preview = previewCsvHeaders(text);
  if (!preview.ok) return preview;

  const { headers, delimiter } = preview.value;
  const idx = (name: string | null | undefined) =>
    name ? headers.findIndex((h) => h.trim() === name) : -1;

  const timeIdx = idx(mapping.time);
  const btIdx = idx(mapping.bt);
  const etIdx = idx(mapping.et);
  if (timeIdx < 0) return err("INVALID_INPUT", "时间列映射无效");
  if (btIdx < 0 && etIdx < 0) {
    return err("INVALID_INPUT", "至少映射 BT 或 ET 之一");
  }

  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n").filter((l) => l.trim().length > 0);
  const samples: RoastSample[] = [];
  const exclusionReasons: Record<string, number> = {};
  let excludedRowCount = 0;
  const bump = (reason: string) => {
    exclusionReasons[reason] = (exclusionReasons[reason] ?? 0) + 1;
    excludedRowCount += 1;
  };

  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]!, delimiter);
    const tSeconds = parseTimeToSeconds(cells[timeIdx] ?? "");
    if (tSeconds === null) {
      bump("invalid_time");
      continue;
    }
    const btRaw = btIdx >= 0 ? parseNumberLoose(cells[btIdx] ?? "") : null;
    const etRaw = etIdx >= 0 ? parseNumberLoose(cells[etIdx] ?? "") : null;
    if (btRaw === null && etRaw === null) {
      bump("missing_temps");
      continue;
    }
    samples.push({
      tSeconds,
      btC:
        btRaw === null
          ? null
          : normalizeTemperature(btRaw, mapping.temperatureUnit),
      etC:
        etRaw === null
          ? null
          : normalizeTemperature(etRaw, mapping.temperatureUnit),
      sourceRow: i + 1,
      qualityFlags: [],
    });
  }

  if (!samples.length) {
    return err("INSUFFICIENT_DATA", "未能解析出有效采样行", {
      exclusionReasons,
    });
  }

  return ok({
    parserName: GENERIC_CSV_PARSER_NAME,
    parserVersion: GENERIC_CSV_PARSER_VERSION,
    headers,
    samples,
    totalSourceRows: lines.length - 1,
    excludedRowCount,
    exclusionReasons,
  });
}
