import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { listRoastBatches } from "@/services/roast-service";
import { NewExperimentForm } from "@/components/cupping/new-experiment-form";

export const runtime = "nodejs";

type Props = {
  searchParams: Promise<{ control?: string; treatment?: string }>;
};

export default async function NewExperimentPage({ searchParams }: Props) {
  return withStudioDb(async (db, ownerId) => {
    const q = await searchParams;
    const batches = listRoastBatches(db, ownerId).map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
    }));

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link
            href="/production/experiments"
            className="text-muted-foreground hover:text-foreground"
          >
            ← 实验列表
          </Link>
        </div>
        <header>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink">
            新建受控实验
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            声明一个主变量变化；其余条件尽量一致，结果用杯测验证。
          </p>
        </header>
        <NewExperimentForm
          batches={batches}
          initialControlId={q.control}
          initialTreatmentId={q.treatment}
        />
      </div>
    );

  });
}
