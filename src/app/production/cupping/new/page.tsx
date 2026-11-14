import Link from "next/link";
import { getDb } from "@/db/client";
import {
  listActiveTemplateVersions,
  listRoastedLotsForCupping,
} from "@/services/cupping-service";
import { NewCuppingForm } from "@/components/cupping/new-cupping-form";

export const runtime = "nodejs";

export default function NewCuppingPage() {
  const db = getDb();
  const lots = listRoastedLotsForCupping(db);
  const templates = listActiveTemplateVersions(db);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link
          href="/production/cupping"
          className="text-muted-foreground hover:text-foreground"
        >
          ← 杯测列表
        </Link>
      </div>
      <header>
        <h1 className="font-display text-3xl tracking-tight text-brand-ink">
          新建杯测
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          选择熟豆批次后自动关联烘焙批次；模板版本决定评分维度。
        </p>
      </header>
      <NewCuppingForm lots={lots} templates={templates} />
    </div>
  );
}
