import { describe, expect, it } from "vitest";
import {
  assertReadOnlyCommand,
  buildReadCommand,
  hbReadingToSample,
  parseTc4ReadResponse,
  HB_SERIAL_PROFILES,
} from "./hb-tc4";
import {
  createHbSimulator,
  simulatorBootstrapUnits,
  simulatorCharge,
  simulatorPollReading,
  simulatorHandleCommand,
} from "./hb-tc4-simulator";

describe("hb-tc4", () => {
  it("parses full HB channel READ line", () => {
    const r = parseTc4ReadResponse("24.5,185.2,170.1,160.0,25.7");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.etC).toBeCloseTo(185.2);
    expect(r.value.itC).toBeCloseTo(170.1);
    expect(r.value.btC).toBeCloseTo(160.0);
    expect(r.value.chan4C).toBeCloseTo(25.7);
  });

  it("blocks control commands", () => {
    expect(assertReadOnlyCommand("OT1,50").ok).toBe(false);
    expect(assertReadOnlyCommand("PID;ON").ok).toBe(false);
    expect(assertReadOnlyCommand("DCFAN,30").ok).toBe(false);
    expect(assertReadOnlyCommand("READ").ok).toBe(true);
    expect(assertReadOnlyCommand("UNITS,C").ok).toBe(true);
    expect(buildReadCommand()).toBe("READ\n");
  });

  it("Model S profile uses 115200 / 2000ms; Standard 9600 / 4000ms unconfirmed", () => {
    expect(HB_SERIAL_PROFILES.model_s.baudRate).toBe(115200);
    expect(HB_SERIAL_PROFILES.model_s.pollIntervalMs).toBe(2000);
    expect(HB_SERIAL_PROFILES.model_s.protocolStatus).toBe("verified_tc4");
    expect(HB_SERIAL_PROFILES.standard.baudRate).toBe(9600);
    expect(HB_SERIAL_PROFILES.standard.pollIntervalMs).toBe(4000);
    expect(HB_SERIAL_PROFILES.standard.protocolStatus).toBe(
      "baud_verified_protocol_unconfirmed",
    );
  });
});

describe("hb-tc4-simulator", () => {
  it("returns parseable demo READ lines and advances time", () => {
    let state = createHbSimulator("model_s");
    const boot = simulatorBootstrapUnits(state, "C");
    expect(boot.ok).toBe(true);
    if (!boot.ok) return;
    state = simulatorCharge(boot.value);
    const first = simulatorPollReading(state);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.reading.btC).not.toBeNull();
    const sample = hbReadingToSample(first.value.reading, 0, 1);
    expect(sample.btC).toBe(first.value.reading.btC);
    expect(first.value.state.elapsedSeconds).toBeGreaterThan(0);
    expect(first.value.state.isDemo).toBe(true);
  });

  it("rejects forbidden commands in simulator", () => {
    const state = createHbSimulator();
    expect(simulatorHandleCommand(state, "OT1,80").ok).toBe(false);
  });
});
