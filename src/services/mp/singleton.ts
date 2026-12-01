import { assertNoServiceRoleInEnv } from "@/lib/supabase/env";
import { MpGateway } from "./gateway";
import { MpPreviewStore } from "./store";

let gateway: MpGateway | undefined;

/** 路由使用的预览网关。调用前仍执行 assertNoServiceRoleInEnv。 */
export function getMpGateway(): MpGateway {
  assertNoServiceRoleInEnv();
  if (!gateway) gateway = MpGateway.create();
  return gateway;
}

export function resetMpGatewayForTests(): MpGateway {
  gateway = MpGateway.create(new MpPreviewStore({ rateLimit: false }));
  return gateway;
}
