import { gateway, mpResponse, readJson, previewPersistenceUnavailable } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  const { id } = await ctx.params;
  return mpResponse(
    gateway().updateAddress(
      req.headers.get("authorization"),
      id,
      await readJson(req),
      req.headers.get("idempotency-key"),
    ),
  );
}

export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const blocked = previewPersistenceUnavailable();
  if (blocked) return blocked;
  const { id } = await ctx.params;
  return mpResponse(gateway().deleteAddress(req.headers.get("authorization"), id));
}
