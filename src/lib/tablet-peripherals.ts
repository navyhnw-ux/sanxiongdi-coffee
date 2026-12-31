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
  const match = trimmed.match(/^(?:(?:ST|US),\s*(?:(?:GS|NT),\s*)?)?([+-]?\d+(?:\.\d+)?)\s*(kg|g)?\s*$/i);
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
  | { kind: "trace"; code: string; storefront?: string }
  | { kind: "sku"; code: string }
  | { kind: "unknown"; code: string };

export function classifyScan(code: string): ScannerEvent {
  const value = code.trim();
  const scoped = /^v3\.([A-Za-z0-9_-]{1,96})\.([A-Za-z0-9_-]{22,32})$/.exec(value);
  if (scoped) return { kind: "trace", code: scoped[2], storefront: scoped[1] };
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

export type ScalePort = {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
};

/** Adapts the existing text protocol to Web Serial and releases the port on cancellation. */
export async function streamScaleReadings(
  port: ScalePort,
  onReading: (reading: ScaleReading) => void,
  signal: AbortSignal,
  onInvalid?: () => void,
) {
  await port.open({ baudRate: 9600 });
  const reader = port.readable?.getReader();
  const cancel = () => void reader?.cancel().catch(() => {});
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (!reader) throw new Error("电子秤没有读数");
    if (signal.aborted) return;
    const decoder = new TextDecoder();
    let carry = "";
    while (!signal.aborted) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const lines = (carry + decoder.decode(chunk.value, { stream: true })).split(/\r?\n/);
      carry = (lines.pop() ?? "").slice(-256);
      for (const line of lines) {
        if (signal.aborted) return;
        const reading = parseScaleLine(line);
        if (reading) onReading(reading);
        else if (line.trim()) onInvalid?.();
      }
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader?.releaseLock();
    await port.close();
  }
}

/** Supplies a validated trace label to the system print dialog. */
export async function printTraceLabel(
  target: Window,
  label: { code: string; storefront?: string; batch: string; product: string },
  print: () => void = () => target.print(),
) {
  const { makeTraceLabel } = await import("./trace-label");
  const svg = makeTraceLabel(label);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    target.opener = null;
    target.document.title = "追溯标签";
    const image = target.document.createElement("img");
    image.alt = "批次追溯标签";
    image.src = url;
    target.document.body.replaceChildren(image);
    await image.decode();
    print();
  } finally {
    URL.revokeObjectURL(url);
  }
}
