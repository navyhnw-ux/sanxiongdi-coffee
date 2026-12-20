import { BridgeHistory } from "./bridge-history";
import { BridgeRegister } from "./bridge-register";
import { BridgeCurve } from "./bridge-curve";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { verifiedActiveStudio } from "@/lib/studio-auth-v3";
import { StatusBadge } from "@/components/ui/status-badge";

type Device = {
  device_id: string;
  machine_name: string;
  brand: string;
  last_seen_at: string | null;
  online: boolean;
  batch_id: string | null;
  readings: Record<string, number> | null;
};

export async function BridgeDeviceList() {
  if (!isSupabaseConfigured()) return null;
  const context = await verifiedActiveStudio();
  if (!context.ok) return null;
  const { data, error } = await context.supabase.rpc("machine_bridge_overview", {
    p_studio_id: context.active.studioId,
  });
  const devices = (data ?? []) as Device[];
  return (
    <section aria-label="已连接设备" className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-foreground">已连接设备</h2>
      {context.active.role === "owner" && <BridgeRegister key={context.active.studioId} studio={context.active.studioId} />}
      {error && <p role="status" className="text-sm text-text-secondary">暂时无法读取设备状态。</p>}
      {!error && !devices.length && <p className="text-sm text-text-secondary">当前工作室还没有登记采集桥接器。</p>}
      {devices.length > 0 && (
        <ul className="divide-y divide-border border border-border bg-bg-elevated">
          {devices.map((device) => {
            return (
              <li key={device.device_id} className="grid gap-2 p-3 sm:grid-cols-3">
                <div><strong>{device.machine_name}</strong><p className="text-sm text-text-secondary">{device.brand}</p></div>
                <div className="text-sm tabular-nums">
                  BT {device.readings?.BT ?? "—"} °C · ET {device.readings?.ET ?? "—"} °C
                  <p>RoR {device.readings?.RoR ?? "—"} °C/min</p>
                </div>
                <div className="text-sm"><StatusBadge label={device.online ? "在线" : "离线"} tone={device.online ? "ok" : "neutral"} />
                  <p>批次 {device.batch_id ?? "—"}</p>
                  <BridgeHistory key={context.active.studioId} device={device.device_id} studio={context.active.studioId} />
                {device.batch_id && <div className="sm:col-span-3"><BridgeCurve key={device.batch_id} device={device.device_id} batch={device.batch_id} studio={context.active.studioId} /></div>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
