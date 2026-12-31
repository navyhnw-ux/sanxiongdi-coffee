import { describe, expect, it, vi } from "vitest";
import { classifyScan, parseScaleLine, peripheralLabel, pushScannerKey, streamScaleReadings, tracePrintJob } from "./tablet-peripherals";

describe("平板外设解析", () => {
  it("解析克和千克，并区分不稳定读数", () => {
    expect(parseScaleLine("ST,GS,  227.4 g")).toMatchObject({ grams: 227.4, stable: true });
    expect(parseScaleLine("US,GS, 0.454 kg")).toMatchObject({ grams: 454, stable: false });
    expect(parseScaleLine("227")).toMatchObject({ grams: 227, stable: true });
    expect(parseScaleLine("ERROR 227g")).toBeNull();
    expect(parseScaleLine("1e227")).toBeNull();
    expect(parseScaleLine("0 g")).toBeNull();
    expect(parseScaleLine("not-a-scale")).toBeNull();
  });

  it("扫码枪快速回车才提交，慢速按键清空缓冲", () => {
    let buffer = "";
    for (const key of ["A", "B", "C", "D"]) {
      buffer = pushScannerKey(buffer, key, 20).buffer;
    }
    const emitted = pushScannerKey(buffer, "Enter", 30);
    expect(emitted.emit).toBe("ABCD");
    expect(pushScannerKey("ABCDEFGH", "Z", 500).buffer).toBe("Z");
  });

  it("追溯码、规格码和未知码分开", () => {
    expect(classifyScan("abCDEfghijklmnopqrstuv").kind).toBe("trace");
    expect(classifyScan("rock_blend_1_227")).toEqual({ kind: "sku", code: "rock_blend_1_227" });
    expect(classifyScan("v3.partner-store.abCDEfghijklmnopqrstuv")).toEqual({
      kind: "trace", code: "abCDEfghijklmnopqrstuv", storefront: "partner-store",
    });
    expect(classifyScan("你好").kind).toBe("unknown");
  });

  it("外设状态用连接、断开、异常和手动区分", () => {
    expect(peripheralLabel("disconnected")).toBe("未连接");
    expect(peripheralLabel("connecting")).toBe("正在连接");
    expect(peripheralLabel("connected")).toBe("已连接");
    expect(peripheralLabel("error")).toBe("连接异常");
    expect(peripheralLabel("manual")).toBe("手动");
  });

  it("没有合格追溯码时不能打印", () => {
    expect(tracePrintJob("")).toEqual({ status: "blocked", reason: "暂无记录" });
    expect(tracePrintJob("short")).toEqual({ status: "blocked", reason: "暂无记录" });
    expect(tracePrintJob("abCDEfghijklmnopqrstuv").status).toBe("ready");
  });
});

describe("平板电子秤流模拟", () => {
  it("拼接分段读数并在结束时释放外设", async () => {
    const encoder = new TextEncoder();
    const readable = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("US,GS, 227"));
        controller.enqueue(encoder.encode(".1 g\r\nST,GS, 0.227 kg\n"));
        controller.close();
      },
    });
    const port = { open: vi.fn(async () => {}), close: vi.fn(async () => {}), readable };
    const read = vi.fn();
    await streamScaleReadings(port, read, new AbortController().signal);
    expect(port.open).toHaveBeenCalledWith({ baudRate: 9600 });
    expect(read.mock.calls.map(([value]) => [value.grams, value.stable])).toEqual([
      [227.1, false], [227, true],
    ]);
    expect(readable.locked).toBe(false);
    expect(port.close).toHaveBeenCalledOnce();
  });

  it("取消空闲流时清理未完成读操作", async () => {
    const cancel = vi.fn();
    const readable = new ReadableStream<Uint8Array>({ cancel });
    const port = { open: async () => {}, close: vi.fn(async () => {}), readable };
    const connection = new AbortController();
    const reading = streamScaleReadings(port, vi.fn(), connection.signal);
    await Promise.resolve();
    connection.abort();
    await reading;
    expect(cancel).toHaveBeenCalledOnce();
    expect(readable.locked).toBe(false);
    expect(port.close).toHaveBeenCalledOnce();
  });
});

it("电子秤归零后失效上一笔稳定读数", async () => {
  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("ST,GS, 227 g\nST,GS, 0 g\n"));
      controller.close();
    },
  });
  let current: number | null = null;
  await streamScaleReadings({ open: async () => {}, close: async () => {}, readable },
    r => { current = r.grams; }, new AbortController().signal, () => { current = null; });
  expect(current).toBeNull();
});
