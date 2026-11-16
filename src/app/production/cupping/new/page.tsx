import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import {
  listActiveTemplateVersions,
  listRoastedLotsForCupping,
} from "@/services/cupping-service";
import { NewCuppingForm } from "@/components/cupping/new-cupping-form";
import { buttonVariants } from "@/components/ui/button";
import { Toolbar } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function NewCuppingPage() {
  return withStudioDb(async (db, ownerId) => {
    const lots = listRoastedLotsForCupping(db, ownerId);
    const templates = listActiveTemplateVersions(db, ownerId);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="新建杯测"
          description="选择熟豆批次后自动关联烘焙批次；模板版本决定评分维度。"
        >
          <Link
            href="/production/cupping"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            杯测列表
          </Link>
        </Toolbar>
        <NewCuppingForm lots={lots} templates={templates} />
      </div>
    );
  });
}
