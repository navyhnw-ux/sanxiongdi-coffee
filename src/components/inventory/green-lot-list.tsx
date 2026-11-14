import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { DEMO_LABEL, demoGreenLots } from "@/data/demo";
import { calculateAvailableQty } from "@/domain/inventory";
import { formatWeightGrams } from "@/lib/format";

const qualityLabel = {
  pending: "待检",
  released: "可用",
  quarantined: "隔离",
} as const;

export function GreenLotList() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="animate-fade-up flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink">
            生豆库存
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            实物、质量状态与预留分开展示；可用量 = 已放行 − 预留。
          </p>
        </div>
        <Badge
          variant="outline"
          className="shrink-0 border-warning/40 bg-warning/15 text-warning-foreground"
        >
          {DEMO_LABEL}
        </Badge>
      </div>

      <ul className="animate-fade-up-delay-1 space-y-3">
        {demoGreenLots.map((lot) => {
          const available = calculateAvailableQty(
            lot.releasedGrams,
            lot.reservedGrams,
          );
          return (
            <li key={lot.id}>
              <Link
                href={`/inventory/green-lots/${lot.id}`}
                className="block rounded-xl border border-border/80 bg-card/80 p-4 transition hover:border-primary/30"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-foreground">{lot.name}</p>
                    <p className="text-xs text-muted-foreground">
                      供应商批次：{lot.supplierLotCode}
                    </p>
                  </div>
                  <Badge variant="secondary">
                    {qualityLabel[lot.qualityStatus]}
                  </Badge>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-md bg-muted/50 px-2 py-2">
                    <dt className="text-muted-foreground">在库</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {formatWeightGrams(lot.onHandGrams)}
                    </dd>
                  </div>
                  <div className="rounded-md bg-muted/50 px-2 py-2">
                    <dt className="text-muted-foreground">预留</dt>
                    <dd className="mt-1 text-sm font-medium">
                      {formatWeightGrams(lot.reservedGrams)}
                    </dd>
                  </div>
                  <div className="rounded-md bg-muted/50 px-2 py-2">
                    <dt className="text-muted-foreground">可用</dt>
                    <dd className="mt-1 text-sm font-medium text-primary">
                      {available.ok
                        ? formatWeightGrams(available.value)
                        : "—"}
                    </dd>
                  </div>
                </dl>
                <p className="mt-2 text-xs text-muted-foreground">
                  {lot.process}
                  {lot.variety ? ` · ${lot.variety}` : ""}
                  {lot.moisturePercent !== null
                    ? ` · 水分 ${lot.moisturePercent}%（实测）`
                    : " · 水分未知"}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
