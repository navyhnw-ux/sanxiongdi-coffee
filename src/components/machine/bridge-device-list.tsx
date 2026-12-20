import { BridgeRegister } from "./bridge-register";
import { BridgeOverview } from "./bridge-overview";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";

export async function BridgeDeviceList() {
  if (!isSupabaseConfigured()) return null;
  const context = await verifiedActiveStudio();
  if (!context.ok || context.active.role === "sales") return null;
  const studio = context.active.studioId;
  const { data, error } = await context.supabase.rpc("machine_comparison_v12", { p_studio_id: studio });
  return (
    <section aria-label="已连接设备" className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-foreground">已连接设备</h2>
      {context.active.role === "owner" && <BridgeRegister key={studio} studio={studio} />}
      <BridgeOverview key={studio} studio={studio} initial={error ? null : data} />
    </section>
  );
}
