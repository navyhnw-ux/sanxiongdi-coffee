import { WorkbenchStudioPicker } from "@/components/workbench/workbench-studio-picker";
import { WorkbenchView } from "@/components/workbench/workbench-view";
import { withStudioDb, isForbidden, isUnauthorized, StudioContextQueryError } from "@/db/runtime";
import { buildWorkbenchModel } from "@/domain/efficiency";
import { loadWorkbench } from "@/lib/load-efficiency";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const runtime = "nodejs";

export default async function WorkbenchPage() {
  const offline = !isSupabaseConfigured();
  try {
    return await withStudioDb(async (db, ownerId) => {
      const model = loadWorkbench(db, ownerId, offline);
      return <WorkbenchView model={model} />;
    });
  } catch (error) {
    if (isUnauthorized(error)) {
      return (
        <WorkbenchView
          model={buildWorkbenchModel({
            now: new Date(),
            offline: false,
            signedOut: true,
            roasts: [],
            cuppings: [],
            documents: [],
            orders: [],
            shipments: [],
            movements: [],
            lots: [],
          })}
        />
      );
    }
    if (isForbidden(error)) {
      return <WorkbenchStudioPicker />;
    }
    if (error instanceof StudioContextQueryError) {
      return (
        <section className="mx-auto grid max-w-lg gap-3 p-6" role="alert">
          <h1 className="text-xl font-semibold">暂时无法读取工作室</h1>
          <p>请稍后重试。</p>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="underline" href="/">重试</a>
        </section>
      );
    }
    throw error;
  }
}
