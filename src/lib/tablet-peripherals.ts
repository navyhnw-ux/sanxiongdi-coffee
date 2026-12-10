/**
 * 外设适配。没有真机时只解析约定文本，不宣称设备验收通过。
 * 电子秤：一行文本，克或千克。未指定品牌，串口参数见文档。
 * 扫码枪：键盘楔入，回车结束。
 * 标签机：本层只判断能否生成既有追溯标签，不发送 ESC/POS。
 */

export type PeripheralLink = "disconnected" | "connecting" | "connected" | "error" | "manual";

export function peripheralLabel(state: PeripheralLink): string {
  switch (state) {
    case "disconnected":
      return "未连接";
    case "connecting":
      return "正在连接";
    case "connected":
      return "已连接";
    case "error":
      return "连接异常";
    case "manual":
      return "手动";
  }
}

export type ScaleReading = {
  grams: number;
  stable: boolean;
  raw: string;
};

export function parseScaleLine(line: string): ScaleReading | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/([+-]?\d+(?:\.\d+)?)\s*(kg|g)?\s*$/i);
  if (!match?.[1]) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const unit = (match[2] ?? "g").toLowerCase();
  const grams = unit === "kg" ? Math.round(value * 1000 * 10) / 10 : value;
  if (grams <= 0 || grams > 50_000) return null;
  const unstable = /^US,/i.test(trimmed);
  const stable = !unstable && (/^ST,/i.test(trimmed) || !/^(ST|US),/i.test(trimmed));
  return { grams, stable, raw: trimmed };
}

export type ScannerEvent =
  | { kind: "trace"; code: string }
  | { kind: "sku"; code: string }
  | { kind: "unknown"; code: string };

export function classifyScan(code: string): ScannerEvent {
  const value = code.trim();
  if (/^[A-Za-z0-9_-]{22,32}$/.test(value)) return { kind: "trace", code: value };
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(value)) return { kind: "sku", code: value };
  return { kind: "unknown", code: value };
}

/** 连续按键间隔短于 80ms 视为扫码枪，慢速输入留给人工。回车才提交。 */
export function pushScannerKey(
  buffer: string,
  key: string,
  gapMs: number,
): { buffer: string; emit: string | null } {
  const next = gapMs > 80 ? "" : buffer;
  if (key === "Enter") {
    return { buffer: "", emit: next.length >= 4 ? next : null };
  }
  if (key.length !== 1) return { buffer: next, emit: null };
  return { buffer: next + key, emit: null };
}

export type PrintJob =
  | { status: "ready"; code: string }
  | { status: "blocked"; reason: "暂无记录" };

export function tracePrintJob(code: string | null | undefined): PrintJob {
  if (!code || !/^[A-Za-z0-9_-]{22,32}$/.test(code)) {
    return { status: "blocked", reason: "暂无记录" };
  }
  return { status: "ready", code };
}
