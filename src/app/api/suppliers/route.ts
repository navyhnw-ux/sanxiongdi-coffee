export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import { createSupplier, listSuppliers } from "@/services/catalog-service";

export async function GET() {
  return jsonOk(listSuppliers(getDb()));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    name?: string;
    contactNote?: string | null;
  } | null;
  if (!body?.name) return jsonError("INVALID_INPUT", "name 必填");
  return jsonResult(
    createSupplier(getDb(), {
      name: body.name,
      contactNote: body.contactNote,
    }),
    201,
  );
}
