import { isMiniProgramAuthorization } from "@/domain/mp/access";
import { mpHttpStatus } from "@/domain/mp/types";
import { studioApi } from "@/db/runtime";
import { jsonError, jsonOk } from "@/lib/api";
import { getMpGateway } from "@/services/mp/singleton";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (isMiniProgramAuthorization(request.headers.get("authorization"))) {
    return jsonError("FORBIDDEN", "消费者不能更新烘焙进度", 403);
  }
  const { id } = await ctx.params;
  const body = (await request.json()) as { stage?: unknown };
  return studioApi(async () => {
    const result = getMpGateway().merchantAdvance(id, body.stage);
    if (!result.ok) {
      return jsonError(result.error.code, result.error.message, mpHttpStatus(result.error.code));
    }
    return jsonOk(result.value);
  });
}
