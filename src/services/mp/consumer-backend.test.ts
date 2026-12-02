import { afterEach, describe, expect, it } from "vitest";
import { POST as notifyPay } from "@/app/api/mp/v1/payments/wechat/notify/route";
import { POST as createOrder } from "@/app/api/mp/v1/orders/route";
import { readMpCloudGatewayUrl, selectConsumerBackend } from "./consumer-backend";

const originalEnv = { ...process.env };
const env = process.env as Record<string, string | undefined>;

afterEach(() => {
  for (const key of Object.keys(env)) {
    if (!(key in originalEnv)) delete env[key];
  }
  Object.assign(env, originalEnv);
});

describe("consumer backend selection", () => {
  it("fails closed in production when the cloud gateway is missing", async () => {
    env.NODE_ENV = "production";
    delete env.MP_CLOUD_GATEWAY_URL;
    expect(selectConsumerBackend()).toEqual({ mode: "blocked" });
    const response = await createOrder(
      new Request("http://localhost/api/mp/v1/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: { code: "CLOUD_STORAGE_REQUIRED" },
    });
  });

  it("rejects insecure gateway URLs and does not invent a paid notification", async () => {
    expect(readMpCloudGatewayUrl({ MP_CLOUD_GATEWAY_URL: "http://example.com/mp" })).toBeNull();
    expect(readMpCloudGatewayUrl({ MP_CLOUD_GATEWAY_URL: "https://user:secret@example.com/mp" })).toBeNull();
    const response = await notifyPay();
    expect(response.status).toBe(501);
    const body = await response.json();
    expect(body.error.code).toBe("PAYMENT_NOT_CONFIGURED");
    expect(JSON.stringify(body)).not.toContain("paid");
    expect(body.error.details.paymentStatus).toBe("offline_pending");
  });
});
