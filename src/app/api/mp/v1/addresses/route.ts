import { gateway, mpResponse, readJson } from "../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  return mpResponse(gateway().listAddresses(req.headers.get("authorization")));
}

export async function POST(req: Request) {
  return mpResponse(
    gateway().createAddress(
      req.headers.get("authorization"),
      await readJson(req),
      req.headers.get("idempotency-key"),
    ),
  );
}
