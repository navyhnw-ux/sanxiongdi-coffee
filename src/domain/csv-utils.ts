/** 轻量 CSV/TSV 行拆分：支持逗号或制表符，不引入额外依赖 */

export function detectDelimiter(headerLine: string): "," | "\t" | ";" {
  const tabs = (headerLine.match(/\t/g) ?? []).length;
  const commas = (headerLine.match(/,/g) ?? []).length;
  const semis = (headerLine.match(/;/g) ?? []).length;
  if (tabs >= commas && tabs >= semis && tabs > 0) return "\t";
  if (semis > commas) return ";";
  return ",";
}

export function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** 解析 mm:ss 或 m:ss 或纯秒数为秒 */
export function parseTimeToSeconds(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  if (/^-?\d+(\.\d+)?$/.test(text)) {
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
  }
  const m = text.match(/^(-?\d+):(\d{1,2})(?:\.(\d+))?$/);
  if (!m) return null;
  const minutes = Number(m[1]);
  const seconds = Number(m[2]);
  const frac = m[3] ? Number(`0.${m[3]}`) : 0;
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) return null;
  const sign = minutes < 0 ? -1 : 1;
  return sign * (Math.abs(minutes) * 60 + seconds + frac);
}

export function parseNumberLoose(raw: string): number | null {
  const text = raw.trim().replace(/,/g, "");
  if (!text || text === "-" || text === "NA" || text === "null") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}
