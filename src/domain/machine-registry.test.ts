import { describe, expect, it } from "vitest";
import { getMachineById, getMachineCatalog } from "./machine-registry";

describe("machine-registry", () => {
  it("lists HB as direct-read and others as pending or file import", () => {
    const catalog = getMachineCatalog();
    expect(catalog.length).toBeGreaterThanOrEqual(10);
    const hb = getMachineById("hb-roasters");
    expect(hb?.directReadImplemented).toBe(true);
    expect(hb?.status).toBe("direct_read_supported");
    expect(
      catalog.filter((m) => m.id !== "hb-roasters" && m.id !== "generic-file")
        .every((m) => m.status === "registered_pending"),
    ).toBe(true);
  });
});
