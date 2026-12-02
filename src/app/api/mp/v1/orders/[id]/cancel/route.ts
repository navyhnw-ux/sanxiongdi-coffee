import { gateway, mpResponse } from "../../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  return mpResponse(
    gateway().cancelOrder(
      req.headers.get("authorization"),
      id,
      req.headers.get("idempotency-key"),
    ),
  );
}
