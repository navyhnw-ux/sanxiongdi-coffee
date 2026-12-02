import { gateway, mpResponse } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  return mpResponse(gateway().logout(req.headers.get("authorization")));
}
