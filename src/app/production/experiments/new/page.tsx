import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { listRoastBatches } from "@/services/roast-service";
import { NewExperimentForm } from "@/components/cupping/new-experiment-form";
import { buttonVariants } from "@/components/ui/button";
import { Toolbar } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";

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
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="新建受控实验"
          description="声明一个主变量变化；其余条件尽量一致，结果用杯测验证。"
        >
          <Link
            href="/production/experiments"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            实验列表
          </Link>
        </Toolbar>
        <NewExperimentForm
          batches={batches}
          initialControlId={q.control}
          initialTreatmentId={q.treatment}
        />
      </div>
    );
  });
}
