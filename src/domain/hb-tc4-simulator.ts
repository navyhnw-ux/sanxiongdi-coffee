import {
  buildReadCommand,
  buildUnitsCommand,
  parseTc4ReadResponse,
  type HbChannelReading,
  type HbUnits,
  type HbVariant,
  HB_SERIAL_PROFILES,
} from "./hb-tc4";
import { err, ok, type Result } from "./result";

/**
 * hb-tc4-simulator：用与真机相同的 READ 应答格式驱动单测与页面预览。
 * 数据一律视为演示；不假装已连接用户烘豆机。
 */

export const HB_SIMULATOR_ID = "hb-tc4-simulator";

export type HbSimulatorState = {
  variant: HbVariant;
  units: HbUnits;
  /** 烘焙经过秒数（模拟） */
  elapsedSeconds: number;
  charged: boolean;
  isDemo: true;
};

export function createHbSimulator(
  variant: HbVariant = "model_s",
): HbSimulatorState {
  return {
    variant,
    units: "C",
    elapsedSeconds: 0,
    charged: false,
    isDemo: true,
  };
}

/** 简化豆温轨迹：入豆后升温，供演示 RoR */
function demoBeanTempC(t: number, charged: boolean): number {
  if (!charged) return 25 + Math.min(t, 30) * 0.2;
  const x = Math.max(0, t);
  // 平滑升温至约 210°C
  return 80 + 130 * (1 - Math.exp(-x / 180)) + 8 * Math.sin(x / 40);
}

function demoExhaustTempC(bt: number, t: number): number {
  return bt + 12 + 3 * Math.sin(t / 55);
}

function demoInletTempC(t: number): number {
  return 160 + 40 * (1 - Math.exp(-t / 200));
}

function formatTemp(n: number, units: HbUnits): string {
  const v = units === "F" ? (n * 9) / 5 + 32 : n;
  return v.toFixed(1);
}

/**
 * 生成一行 TC4 READ 应答：ambient,chan1(ET),chan2(IT),chan3(BT),chan4
 */
export function simulatorReadLine(state: HbSimulatorState): string {
  const t = state.elapsedSeconds;
  const bt = demoBeanTempC(t, state.charged);
  const et = demoExhaustTempC(bt, t);
  const it = demoInletTempC(t);
  const ambient = 24.5;
  const chan4 = ambient + 1.2;
  const u = state.units;
  return [
    formatTemp(ambient, u),
    formatTemp(et, u),
    formatTemp(it, u),
    formatTemp(bt, u),
    formatTemp(chan4, u),
  ].join(",");
}

export function simulatorHandleCommand(
  state: HbSimulatorState,
  command: string,
): Result<{ state: HbSimulatorState; response: string | null }> {
  const trimmed = command.trim().replace(/\r?\n$/, "");
  const head = trimmed.split(/[\s,;]+/)[0]!.toUpperCase();

  if (head === "UNITS") {
    const unitTok = trimmed.split(/[\s,;]+/)[1]?.toUpperCase();
    if (unitTok !== "C" && unitTok !== "F") {
      return err("INVALID_INPUT", "UNITS 仅接受 C 或 F");
    }
    return ok({
      state: { ...state, units: unitTok },
      response: `# units ${unitTok}`,
    });
  }

  if (head === "READ") {
    return ok({
      state,
      response: simulatorReadLine(state),
    });
  }

  return err("QUALITY_BLOCKED", `模拟器拒绝非只读命令「${head}」`);
}

export function simulatorTick(
  state: HbSimulatorState,
  deltaSeconds?: number,
): HbSimulatorState {
  const step =
    deltaSeconds ??
    HB_SERIAL_PROFILES[state.variant].pollIntervalMs / 1000;
  return {
    ...state,
    elapsedSeconds: state.elapsedSeconds + step,
  };
}

export function simulatorCharge(state: HbSimulatorState): HbSimulatorState {
  return { ...state, charged: true, elapsedSeconds: 0 };
}

export function simulatorPollReading(
  state: HbSimulatorState,
): Result<{ state: HbSimulatorState; reading: HbChannelReading }> {
  const cmd = buildReadCommand();
  const handled = simulatorHandleCommand(state, cmd);
  if (!handled.ok) return handled;
  const parsed = parseTc4ReadResponse(handled.value.response ?? "");
  if (!parsed.ok) return parsed;
  const next = simulatorTick(handled.value.state);
  return ok({ state: next, reading: parsed.value });
}

export function simulatorBootstrapUnits(
  state: HbSimulatorState,
  units: HbUnits = "C",
): Result<HbSimulatorState> {
  const handled = simulatorHandleCommand(state, buildUnitsCommand(units));
  if (!handled.ok) return handled;
  return ok(handled.value.state);
}
