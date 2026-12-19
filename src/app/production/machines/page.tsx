import { withStudioDb } from "@/db/runtime";
import { getMachineCatalog } from "@/domain/machine-registry";
import { HbConsole } from "@/components/machine/hb-console";
import { BridgeDeviceList } from "@/components/machine/bridge-device-list";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import {
  MACHINE_CONNECT_MODE_LABEL,
  MACHINE_SUPPORT_STATUS_LABEL,
  machineSupportTone,
} from "@/lib/machine-labels";
import { listRoastBatches } from "@/services/roast-service";

export const runtime = "nodejs";

export default async function MachinesPage() {
  return withStudioDb(async (db, ownerId) => {
    const catalog = getMachineCatalog();
    const batches = listRoastBatches(db, ownerId).map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
    }));

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="设备"
          description="HB 直连读取与曲线文件导入。机边只读，不发送控制指令。"
        >
          <StatusBadge label="只读适配层" tone="ok" />
        </Toolbar>

        <BridgeDeviceList />

        <section className="flex flex-col gap-3" aria-label="机型目录">
          <h2 className="text-sm font-semibold text-foreground">机型目录</h2>
          <ul className="divide-y divide-border border border-border">
            {catalog.map((m) => (
              <li
                key={m.id}
                className="flex flex-col gap-2 px-3 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{m.brand}</span>
                    <StatusBadge
                      label={MACHINE_SUPPORT_STATUS_LABEL[m.status]}
                      tone={machineSupportTone(m.status)}
                    />
                  </div>
                  <p className="mt-1 text-xs text-text-tertiary">
                    {m.typicalModels}
                  </p>
                  <p className="mt-1 text-xs text-text-tertiary">{m.notes}</p>
                </div>
                <div className="shrink-0 text-xs text-text-tertiary sm:text-right">
                  <p>
                    连接：
                    {m.connectModes
                      .map((c) => MACHINE_CONNECT_MODE_LABEL[c])
                      .join(" / ")}
                  </p>
                  <p className="mt-1">可读：{m.readableFields.join("、")}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <HbConsole batches={batches} />
      </div>
    );
  });
}
