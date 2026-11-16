export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import { createSupplier, listSuppliers } from "@/services/catalog-service";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listSuppliers(db, ownerId));

  });
}

export async function POST(request: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await request.json().catch(() => null)) as {
      name?: string;
      contactNote?: string | null;
    } | null;
    if (!body?.name) return jsonError("INVALID_INPUT", "name 必填");
    return jsonResult(
      createSupplier(db, {
        name: body.name,
        contactNote: body.contactNote,
      }, ownerId),
      201,
    );

  });
}
