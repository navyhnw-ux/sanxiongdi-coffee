import { err, ok, type Result } from "./result";
import type { RoastSample } from "./types";

/**
 * TC4 公开串口协议（命令以换行结束）+ HB 官方通道映射。
 * 严禁复制 Artisan GPL 源码；只实现只读命令。
 *
 * 参考：
 * - TC4 aArtisan commands.txt：READ → ambient,chan1,chan2,chan3,chan4
 * - HB 官方通道：1=出风/排风 ET，2=进风 IT，3=豆温 BT，4=设备/环境或滚筒
 * - artisan-scope.org/machines/hb：Model S CH34x 115200；Standard CP210x 9600
 */

export const HB_TC4_PROTOCOL_VERSION = "hb-tc4-read-v1";

export type HbVariant = "model_s" | "standard";

export type HbSerialProfile = {
  variant: HbVariant;
  baudRate: 115200 | 9600;
  dataBits: 8;
  parity: "none";
  stopBits: 1;
  /** 轮询间隔 ms */
  pollIntervalMs: number;
  driverHint: string;
  /**
   * standard：公开资料确认驱动与波特率；TC4 帧格式未在本仓库用真机核实。
   * 若选择「按 TC4@9600 试验」，仅作试验读取并明确标注。
   */
  protocolStatus: "verified_tc4" | "baud_verified_protocol_unconfirmed";
};

export const HB_SERIAL_PROFILES: Record<HbVariant, HbSerialProfile> = {
  model_s: {
    variant: "model_s",
    baudRate: 115200,
    dataBits: 8,
    parity: "none",
    stopBits: 1,
    pollIntervalMs: 2000,
    driverHint: "CH34x",
    protocolStatus: "verified_tc4",
  },
  standard: {
    variant: "standard",
    baudRate: 9600,
    dataBits: 8,
    parity: "none",
    stopBits: 1,
    pollIntervalMs: 4000,
    driverHint: "CP210x",
    protocolStatus: "baud_verified_protocol_unconfirmed",
  },
};

/** 只读白名单：允许发送的命令前缀（大写） */
export const HB_TC4_ALLOWED_COMMANDS = ["READ", "UNITS"] as const;

/**
 * 控制类指令禁止发送（改火力/风门/滚筒/PID 等）。
 * 含常见 TC4 控制与变体。
 */
export const HB_TC4_FORBIDDEN_COMMANDS = [
  "OT1",
  "OT2",
  "IO3",
  "DCFAN",
  "PID",
  "DWRITE",
  "AWRITE",
  "DPIN",
  "APIN",
  "HTR",
  "FAN",
  "DRUM",
  "BURNER",
] as const;

export type HbChannelReading = {
  ambientC: number | null;
  /** chan1：出风/排风 ET */
  etC: number | null;
  /** chan2：进风 IT */
  itC: number | null;
  /** chan3：豆温 BT */
  btC: number | null;
  /** chan4：设备/环境或滚筒 */
  chan4C: number | null;
  rawLine: string;
  protocolVersion: string;
};

export type HbUnits = "C" | "F";

function parseTempToken(token: string): number | null {
  const t = token.trim();
  if (!t || t.toUpperCase() === "NAN" || t === "-") return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return n;
}

/**
 * 解析 READ 应答：ambient,chan1,chan2,chan3,chan4
 * 部分固件会在末尾附加单位字母（如 C），予以忽略。
 */
export function parseTc4ReadResponse(line: string): Result<HbChannelReading> {
  const raw = line.trim();
  if (!raw) return err("INVALID_INPUT", "READ 应答为空");

  const parts = raw.split(",").map((p) => p.trim());
  if (parts.length < 3) {
    return err(
      "INVALID_INPUT",
      `READ 应答字段不足（期望 ambient,chan1,…，实际 ${parts.length} 段）`,
    );
  }

  // 末尾若是纯单位字母则去掉
  const last = parts[parts.length - 1]!;
  if (/^[CF]$/i.test(last) && parts.length > 5) {
    parts.pop();
  } else if (/^[CF]$/i.test(last) && parts.length === 4) {
    // 形如 ambient,et,bt,C —— 非完整 5 通道，仍尽量解析
    parts.pop();
  }

  const ambientC = parseTempToken(parts[0] ?? "");
  const etC = parseTempToken(parts[1] ?? "");
  const itC = parts.length >= 5 ? parseTempToken(parts[2] ?? "") : null;
  const btC =
    parts.length >= 5
      ? parseTempToken(parts[3] ?? "")
      : parseTempToken(parts[2] ?? "");
  const chan4C = parts.length >= 5 ? parseTempToken(parts[4] ?? "") : null;

  if (etC === null && btC === null) {
    return err("INSUFFICIENT_DATA", "READ 应答中 ET/BT 均不可解析");
  }

  return ok({
    ambientC,
    etC,
    itC: parts.length >= 5 ? itC : null,
    btC,
    chan4C,
    rawLine: raw,
    protocolVersion: HB_TC4_PROTOCOL_VERSION,
  });
}

export function assertReadOnlyCommand(command: string): Result<string> {
  const trimmed = command.trim();
  if (!trimmed) return err("INVALID_INPUT", "命令为空");
  const head = trimmed.split(/[\s,;]+/)[0]!.toUpperCase();
  if (
    (HB_TC4_FORBIDDEN_COMMANDS as readonly string[]).includes(head) ||
    head.startsWith("OT") ||
    head.startsWith("PID")
  ) {
    return err(
      "QUALITY_BLOCKED",
      `禁止发送控制指令「${head}」：本适配层只读温度，不改火力/风门/滚筒`,
    );
  }
  const allowed = (HB_TC4_ALLOWED_COMMANDS as readonly string[]).some(
    (c) => head === c || head.startsWith(`${c},`) || head.startsWith(`${c};`),
  );
  if (!allowed) {
    return err(
      "QUALITY_BLOCKED",
      `未在只读白名单中的命令「${head}」已被拒绝（仅允许 READ / UNITS）`,
    );
  }
  // 统一以换行结束；调用方负责写入
  const normalized = head === "UNITS" ? trimmed.toUpperCase() : head;
  return ok(normalized.endsWith("\n") ? normalized : `${normalized}\n`);
}

export function buildUnitsCommand(units: HbUnits): string {
  return `UNITS,${units}\n`;
}

export function buildReadCommand(): string {
  return "READ\n";
}

/** 将 HB 通道读数转为曲线采样点（RoR 由现有引擎从 BT 序列计算） */
export function hbReadingToSample(
  reading: HbChannelReading,
  tSeconds: number,
  sourceRow: number,
): RoastSample {
  return {
    tSeconds,
    btC: reading.btC,
    etC: reading.etC,
    gasValue: null,
    gasUnit: null,
    airflowValue: null,
    airflowUnit: null,
    sourceRow,
    qualityFlags: [],
  };
}

export function describeHbVariant(variant: HbVariant): string {
  const p = HB_SERIAL_PROFILES[variant];
  if (variant === "model_s") {
    return `Model S（CH34x · ${p.baudRate} 8N1 · 轮询 ${p.pollIntervalMs}ms · TC4 已按公开资料实现）`;
  }
  return `Standard（CP210x · ${p.baudRate} 8N1 · 轮询 ${p.pollIntervalMs}ms · 协议待真机确认）`;
}
