import { studioApiRead } from "@/db/runtime";
import { jsonOk } from "@/lib/api";
import { reconciliationToCsv } from "@/domain/finished-reconciliation";
import { buildFinishedReconciliation } from "@/services/reconciliation-service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return studioApiRead(async (db, ownerId) => {
    const summary = buildFinishedReconciliation(db, ownerId);
    const format = new URL(req.url).searchParams.get("format");
    if (format === "csv") {
      const csv = reconciliationToCsv(summary);
      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="finished-reconciliation.csv"',
        },
      });
    }
    return jsonOk(summary);
  });
}
