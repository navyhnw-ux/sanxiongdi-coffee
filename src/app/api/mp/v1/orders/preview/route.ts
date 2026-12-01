import { gateway, mpResponse, readJson } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  return mpResponse(
    gateway().previewOrder(req.headers.get("authorization"), await readJson(req)),
  );
}
