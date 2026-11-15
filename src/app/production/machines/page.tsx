import { withStudioDb } from "@/db/runtime";
import { getMachineCatalog } from "@/domain/machine-registry";
import { HbConsole } from "@/components/machine/hb-console";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { DEMO_LABEL } from "@/data/demo";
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
      <div className="flex flex-col gap-8">
        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              设备 / 机边读取
            </h1>
            <StatusBadge label="只读适配层" tone="ok" />
          </div>
          <p className="text-sm text-muted-foreground">
            本轮实现 HB 直连读取与 Cropster/Artisan 文件导入。不发送控制命令；云端无真机时请用模拟器（标「演示数据」）。
          </p>
        </header>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium">机型目录</h2>
          <ul className="divide-y divide-border border-y border-border">
            {catalog.map((m) => (
              <li
                key={m.id}
                className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{m.brand}</span>
                    <StatusBadge
                      label={MACHINE_SUPPORT_STATUS_LABEL[m.status]}
                      tone={machineSupportTone(m.status)}
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {m.typicalModels}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{m.notes}</p>
                </div>
                <div className="shrink-0 text-xs text-muted-foreground sm:text-right">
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
          <p className="text-xs text-muted-foreground">
            模拟器与演示夹具均标{" "}
            <Badge
              variant="outline"
              className="border-warning/40 bg-warning/15 text-warning-foreground"
            >
              {DEMO_LABEL}
            </Badge>
            。
          </p>
        </section>

        <HbConsole batches={batches} />
      </div>
    );

  });
}
