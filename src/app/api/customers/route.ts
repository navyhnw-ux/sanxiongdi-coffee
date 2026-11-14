import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import { createCustomer, listCustomers } from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET() {
  return jsonOk(listCustomers(getDb()));
}

export async function POST(req: Request) {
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
    createCustomer(getDb(), {
      code: body.code,
      name: body.name,
      contactNote: body.contactNote,
      isDemo: body.isDemo,
    }),
    201,
  );
}
