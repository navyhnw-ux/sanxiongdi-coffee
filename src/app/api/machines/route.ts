import { NextResponse } from "next/server";
import { getMachineCatalog } from "@/domain/machine-registry";
import { HB_SERIAL_PROFILES } from "@/domain/hb-tc4";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    ok: true,
    value: {
      catalog: getMachineCatalog(),
      hbProfiles: HB_SERIAL_PROFILES,
      readOnly: true,
      controlCommandsForbidden: true,
    },
  });
}
