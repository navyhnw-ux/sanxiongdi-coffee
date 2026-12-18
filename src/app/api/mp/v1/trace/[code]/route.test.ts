import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const code = "FmR8FCHt7OsxG0RGakeFqA";
const request = new Request("http://localhost/api/mp/v1/trace/" + code, {
  headers: { authorization: "Bearer private-session", cookie: "private-cookie=1" },
});

function lookup(token = code) {
  return GET(request, { params: Promise.resolve({ code: token }) });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("published consumer trace", () => {
  it("returns only published DTO fields and sends no workbench credentials", async () => {
    vi.stubEnv("MP_CLOUD_GATEWAY_URL", "https://staging.example.test");
    const gateway = vi.fn().mockResolvedValue(Response.json({
      ok: true,
      value: {
        productName: "岩石拼配", lotCode: "PACK-001", ownerId: "private",
        events: [{ stage: "packed", title: "包装完成", orderId: "private" }],
      },
    }));
    vi.stubGlobal("fetch", gateway);

    const response = await lookup();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ok: true,
      value: { productName: "岩石拼配", lotCode: "PACK-001", events: [{ stage: "packed", title: "包装完成" }] },
    });
    expect(gateway.mock.calls[0].slice(0, 1)).toEqual(["https://staging.example.test/trace/" + code]);
    expect(gateway.mock.calls[0][1].headers).toBeUndefined();
  });

  it("does not query the gateway for invalid codes and hides revoked records", async () => {
    vi.stubEnv("MP_CLOUD_GATEWAY_URL", "https://staging.example.test");
    const gateway = vi.fn().mockResolvedValue(new Response("private", { status: 410 }));
    vi.stubGlobal("fetch", gateway);

    const invalid = await lookup("../finished-lots");
    expect(gateway).not.toHaveBeenCalled();
    const revoked = await lookup();
    expect(revoked.status).toBe(404);
    expect(await revoked.json()).toEqual(await invalid.json());
  });

  it("tells consumers how long to wait when the Staging gateway is throttled", async () => {
    vi.stubEnv("MP_CLOUD_GATEWAY_URL", "https://staging.example.test");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, {
      status: 429, headers: { "retry-after": "15" },
    })));
    const response = await lookup();
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("15");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("never sends a trace request to the production gateway from preview", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://dcxnzyylpzjnalqdpwpt.supabase.co");
    vi.stubEnv("MP_CLOUD_GATEWAY_URL", "https://ehtorkecueqatwympgsy.supabase.co/functions/v1/mp-gateway");
    vi.stubEnv("MP_QA_PUBLIC_READ_KEY", "a".repeat(64));
    vi.stubEnv("MP_QA_ENTRY_KEY", "b".repeat(64));
    const gateway = vi.fn();
    vi.stubGlobal("fetch", gateway);
    expect((await lookup()).status).toBe(503);
    expect(gateway).not.toHaveBeenCalled();
  });

  it("fails closed when publishing is unavailable", async () => {
    vi.stubEnv("MP_CLOUD_GATEWAY_URL", "");
    const gateway = vi.fn();
    vi.stubGlobal("fetch", gateway);
    expect((await lookup()).status).toBe(503);
    expect(gateway).not.toHaveBeenCalled();
  });
});
