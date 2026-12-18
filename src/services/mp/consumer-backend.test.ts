import { afterEach, describe, expect, it } from "vitest";
import { POST as notifyPay } from "@/app/api/mp/v1/payments/wechat/notify/route";
import { POST as createOrder } from "@/app/api/mp/v1/orders/route";
import { GET as merchantOrders } from "@/app/api/studio/mp-orders/route";
import { POST as merchantProgress } from "@/app/api/studio/mp-orders/[id]/progress/route";
import { GET as merchantCatalog, POST as updateMerchantCatalog } from "@/app/api/studio/mp-catalog/route";
import {
  forwardConsumerRequest,
  readMpCloudGatewayUrl,
  selectConsumerBackend,
} from "./consumer-backend";

const originalEnv = { ...process.env };
const env = process.env as Record<string, string | undefined>;

afterEach(() => {
  for (const key of Object.keys(env)) {
    if (!(key in originalEnv)) delete env[key];
  }
  Object.assign(env, originalEnv);
});

describe("consumer backend selection", () => {
  it("blocks hosted traffic even when NODE_ENV is not production and the gateway is missing", () => {
    expect(selectConsumerBackend({ VERCEL_ENV: "preview", NODE_ENV: "development" })).toEqual({ mode: "blocked" });
    expect(selectConsumerBackend({ VERCEL_ENV: "production", NODE_ENV: "development" })).toEqual({ mode: "blocked" });
  });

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
    expect(readMpCloudGatewayUrl({ NODE_ENV: "test", MP_CLOUD_GATEWAY_URL: "http://example.com/mp" })).toBeNull();
    expect(readMpCloudGatewayUrl({ NODE_ENV: "test", MP_CLOUD_GATEWAY_URL: "https://user:secret@example.com/mp" })).toBeNull();
    const response = await notifyPay();
    expect(response.status).toBe(501);
    const body = await response.json();
    expect(body.error.code).toBe("PAYMENT_NOT_CONFIGURED");
    expect(JSON.stringify(body)).not.toContain("paid");
    expect(body.error.details.paymentStatus).toBe("offline_pending");
  });

  it("forwards only a server-configured QA credential and only to catalogue reads", async () => {
    const request = new Request("https://preview.example/api/mp/v1/catalog/products", {
      headers: { "x-mp-qa-read-key": "f".repeat(64) },
    });
    for (const [value, path, expected] of [
      [undefined, "/catalog/products", null],
      ["a".repeat(64), "/catalog/products", "a".repeat(64)],
      ["a".repeat(64), "/orders", null],
    ] as const) {
      if (value) env.MP_QA_PUBLIC_READ_KEY = value;
      else delete env.MP_QA_PUBLIC_READ_KEY;
      const response = await forwardConsumerRequest("https://gateway.example/mp", path, request, async (_, init) => {
        expect(new Headers(init?.headers).get("x-mp-qa-read-key")).toBe(expected);
        return Response.json({ ok: true });
      });
      expect(response.status).toBe(200);
    }
  });

  it("preserves query parameters when forwarding consumer reads to the cloud gateway", async () => {
    let target = "";
    const request = new Request("https://app.example/api/mp/v1/orders?status=shipping&limit=20", {
      headers: { authorization: "Bearer mpr_test" },
    });
    const response = await forwardConsumerRequest(
      "https://gateway.example/mp",
      "/orders",
      request,
      async (input, options) => {
        target = String(input);
        expect(options?.redirect).toBe("error");
        expect(options?.cache).toBe("no-store");
        expect(options?.signal).toBeInstanceOf(AbortSignal);
        return new Response(JSON.stringify({ ok: true, value: { items: [] } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(target).toBe("https://gateway.example/mp/orders?status=shipping&limit=20");
  });

  it("never falls back to preview merchant storage after consumer traffic switches to cloud", async () => {
    env.NODE_ENV = "production";
    env.MP_CLOUD_GATEWAY_URL = "https://gateway.example/mp";
    expect(selectConsumerBackend()).toEqual({
      mode: "cloud",
      baseUrl: "https://gateway.example/mp",
    });

    const requests = [
      merchantOrders(new Request("https://app.example/api/studio/mp-orders")),
      merchantProgress(
        new Request("https://app.example/api/studio/mp-orders/order-1/progress", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ stage: "roasting" }),
        }),
        { params: Promise.resolve({ id: "order-1" }) },
      ),
      merchantCatalog(new Request("https://app.example/api/studio/mp-catalog")),
      updateMerchantCatalog(
        new Request("https://app.example/api/studio/mp-catalog", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ productId: "rock_blend", offered: false }),
        }),
      ),
    ];
    const responses = await Promise.all(requests);
    for (const response of responses) {
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({
        ok: false,
        error: { code: "CLOUD_MERCHANT_GATEWAY_REQUIRED" },
      });
    }
  });
});
