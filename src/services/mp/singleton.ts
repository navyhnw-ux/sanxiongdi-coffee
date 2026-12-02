import { assertNoServiceRoleInEnv } from "@/lib/supabase/env";
import { attachFilePersistence } from "./file-store";
import { MpGateway } from "./gateway";
import { MpPreviewStore } from "./store";

let gateway: MpGateway | undefined;

/**
 * 路由使用的预览网关。本地文件共享给 Web、平板和小程序，不写托管库。
 * 线上 serverless 不保证这份文件还在，订单持久化不在这一增量里。
 */
export function getMpGateway(): MpGateway {
  assertNoServiceRoleInEnv();
  if (!gateway) {
    const store = new MpPreviewStore();
    attachFilePersistence(store);
    gateway = MpGateway.create(store);
  }
  return gateway;
}

export function resetMpGatewayForTests(): MpGateway {
  gateway = MpGateway.create(new MpPreviewStore({ rateLimit: false }));
  return gateway;
}
