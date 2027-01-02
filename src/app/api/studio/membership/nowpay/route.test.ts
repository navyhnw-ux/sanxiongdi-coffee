import { beforeEach, describe, expect, it, vi } from "vitest";

const { verify, config, probe } = vi.hoisted(() => ({
  verify: vi.fn(), config: vi.fn(), probe: vi.fn(),
}));
vi.mock("@/lib/studio-auth-v3", () => ({ verifiedActiveStudio: verify }));
vi.mock("@/services/billing/nowpay-probe", () => ({ nowpayQueryConfig: config, runNowpayProbe: probe }));

const sync = vi.hoisted(() => vi.fn());
vi.mock("@/services/billing/nowpay-sync", () => ({ syncVerifiedConsult: sync }));
import { POST } from "./route";

function request(body: object, studio = "studio-a") {
  return new Request("https://example.test/api/studio/membership/nowpay", {
    method: "POST",
    headers: { origin: "https://example.test", "x-expected-studio-id": studio },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  verify.mockResolvedValue({ ok: true, user: { id: "buyer-from-auth" }, active: { role: "owner", studioId: "studio-a" } });
  config.mockReturnValue({ consultEnabled: true, ids: { business: "product" } });
});

describe("NowPay workspace owner verification", () => {
  it("rejects the stale workspace and client-supplied buyer", async () => {
    expect((await POST(request({ plan: "business", period: "yearly" }, "studio-b"))).status).toBe(403);
    expect((await POST(request({ plan: "business", period: "yearly", buyer: "someone" }))).status).toBe(400);
    expect(probe).not.toHaveBeenCalled();
  });

  it("requires the selected yearly offer before consulting", async () => {
    probe.mockResolvedValue({ status: "enabled", offers: [{ period: "monthly", matches: true }] });
    const response = await POST(request({ plan: "business", period: "yearly" }));
    expect(await response.json()).toMatchObject({ value: { offerVerified: false, entitlement: null } });
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("consults with the authenticated user for an exact offer", async () => {
    probe.mockResolvedValueOnce({ status: "enabled", offers: [{ period: "yearly", matches: true }] })
      .mockResolvedValueOnce({ decision: { kind: "purchase_required" } });
    const response = await POST(request({ plan: "business", period: "yearly" }));
    expect(await response.json()).toMatchObject({ value: { offerVerified: true, entitlement: { kind: "purchase_required" } } });
    expect(sync).not.toHaveBeenCalled();
    expect(probe).toHaveBeenNthCalledWith(2, { consultEnabled: true, ids: { business: "product" } }, "business", "buyer-from-auth");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
