/**
 * 浏览器 Web Serial（Chromium）HB 只读传输辅助。
 * 云端 VM 无用户真机；不支持时须中文提示，勿假装已连机。
 */

import {
  assertReadOnlyCommand,
  buildReadCommand,
  buildUnitsCommand,
  HB_SERIAL_PROFILES,
  parseTc4ReadResponse,
  type HbChannelReading,
  type HbVariant,
} from "@/domain/hb-tc4";

export type SerialPortLike = {
  open: (options: {
    baudRate: number;
    dataBits?: number;
    parity?: string;
    stopBits?: number;
  }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
};

export function isWebSerialSupported(): boolean {
  return typeof navigator !== "undefined" && "serial" in navigator;
}

export async function requestHbSerialPort(): Promise<SerialPortLike> {
  if (!isWebSerialSupported()) {
    throw new Error("当前浏览器不支持 Web Serial。请使用桌面版 Chrome / Edge，并在本机连接烘豆机。");
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const port = await (navigator as any).serial.requestPort();
  return port as SerialPortLike;
}

export async function openHbPort(
  port: SerialPortLike,
  variant: HbVariant,
): Promise<void> {
  const profile = HB_SERIAL_PROFILES[variant];
  await port.open({
    baudRate: profile.baudRate,
    dataBits: profile.dataBits,
    parity: profile.parity,
    stopBits: profile.stopBits,
  });
}

export class HbSerialSession {
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private buffer = "";
  private readonly encoder = new TextEncoder();
  private readonly decoder = new TextDecoder();

  constructor(private readonly port: SerialPortLike) {}

  async start() {
    if (!this.port.readable || !this.port.writable) {
      throw new Error("串口可读/可写流不可用");
    }
    this.reader = this.port.readable.getReader();
    this.writer = this.port.writable.getWriter();
  }

  async writeCommand(command: string) {
    const checked = assertReadOnlyCommand(command);
    if (!checked.ok) {
      throw new Error(checked.error.message);
    }
    if (!this.writer) throw new Error("串口未打开写入");
    await this.writer.write(this.encoder.encode(checked.value));
  }

  async sendUnitsC() {
    await this.writeCommand(buildUnitsCommand("C"));
  }

  async readOnce(timeoutMs = 1500): Promise<HbChannelReading> {
    await this.writeCommand(buildReadCommand());
    const line = await this.readLine(timeoutMs);
    const parsed = parseTc4ReadResponse(line);
    if (!parsed.ok) throw new Error(parsed.error.message);
    return parsed.value;
  }

  private async readLine(timeoutMs: number): Promise<string> {
    if (!this.reader) throw new Error("串口未打开读取");
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const idx = this.buffer.indexOf("\n");
      if (idx >= 0) {
        const line = this.buffer.slice(0, idx).replace(/\r$/, "");
        this.buffer = this.buffer.slice(idx + 1);
        if (line.trim()) return line;
        continue;
      }
      const remaining = timeoutMs - (Date.now() - start);
      const result = await Promise.race([
        this.reader.read(),
        new Promise<{ done: true; value?: undefined }>((resolve) =>
          setTimeout(() => resolve({ done: true }), Math.max(50, remaining)),
        ),
      ]);
      if (result.done && !("value" in result && result.value)) {
        continue;
      }
      if (result.value) {
        this.buffer += this.decoder.decode(result.value, { stream: true });
      }
    }
    throw new Error("读取 READ 应答超时：请确认机型/波特率与驱动");
  }

  async close() {
    try {
      await this.reader?.cancel();
    } catch {
      /* ignore */
    }
    try {
      this.writer?.releaseLock();
    } catch {
      /* ignore */
    }
    try {
      await this.port.close();
    } catch {
      /* ignore */
    }
  }
}
