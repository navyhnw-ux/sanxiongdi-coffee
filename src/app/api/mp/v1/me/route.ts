import { gateway, mpResponse } from "../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  return mpResponse(gateway().me(req.headers.get("authorization")));
}
