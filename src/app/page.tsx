import { WorkbenchStudioPicker } from "@/components/workbench/workbench-studio-picker";
import { WorkbenchView } from "@/components/workbench/workbench-view";
import { withStudioDb, isForbidden, isUnauthorized } from "@/db/runtime";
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
    throw error;
  }
}
