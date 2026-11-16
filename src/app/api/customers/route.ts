import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import { createCustomer, listCustomers } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listCustomers(db, ownerId));

  });
}

export async function POST(req: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await req.json()) as {
      code?: string;
      name?: string;
      contactNote?: string | null;
      isDemo?: boolean;
    };
    if (!body.code || !body.name) {
      return jsonError("INVALID_INPUT", "编码与名称必填");
    }
    return jsonResult(
      createCustomer(db, {
        code: body.code,
        name: body.name,
        contactNote: body.contactNote,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );

  });
}
