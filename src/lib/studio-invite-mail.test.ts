import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliverStudioInvite } from "./studio-invite-mail";

const email = "recipient@example.invalid";
const link = "https://app.tbcoffeeos.com/invite/accept?token=fixture";
const send = vi.fn<typeof fetch>();

describe("studio invitation delivery", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("RESEND_API_KEY", " shared-fixture ");
    vi.stubEnv("STUDIO_INVITE_RESEND_KEY", undefined);
    vi.stubEnv("STUDIO_INVITE_FROM", undefined);
    vi.stubGlobal("fetch", send);
    send.mockReset().mockResolvedValue(new Response("{}"));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("submits a production invite with the server key and studio sender", async () => {
    expect(await deliverStudioInvite(email, link)).toBe("sent");
    expect(send).toHaveBeenCalledTimes(1);
    const [url, options] = send.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(options?.headers).toMatchObject({ Authorization: "Bearer shared-fixture" });
    expect(JSON.parse(String(options?.body))).toMatchObject({
      from: "三兄弟咖啡 OS <invite@tbcoffeeos.com>", to: [email], text: expect.stringContaining(link),
    });
  });

  it.each(["preview", "development", undefined])("keeps shared credentials off %s", async (env) => {
    vi.stubEnv("VERCEL_ENV", env);
    vi.stubEnv("STUDIO_INVITE_FROM", "team@example.invalid");
    expect(await deliverStudioInvite(email, link)).toBe("unconfigured");
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps the shared sender on the OS domain and requires a key", async () => {
    expect(await deliverStudioInvite(email, link.replace("app.tbcoffeeos.com", "other.invalid"))).toBe("unconfigured");
    vi.stubEnv("RESEND_API_KEY", " ");
    expect(await deliverStudioInvite(email, link)).toBe("unconfigured");
    expect(send).not.toHaveBeenCalled();
  });

  it("prefers explicit invitation credentials", async () => {
    vi.stubEnv("STUDIO_INVITE_RESEND_KEY", "dedicated-fixture");
    vi.stubEnv("STUDIO_INVITE_FROM", "team@example.invalid");
    expect(await deliverStudioInvite(email, link)).toBe("sent");
    const options = send.mock.calls[0][1];
    expect(options?.headers).toMatchObject({ Authorization: "Bearer dedicated-fixture" });
    expect(JSON.parse(String(options?.body)).from).toBe("team@example.invalid");
  });

  it("reports failures without logging recipient, link, response body or credentials", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    send.mockResolvedValueOnce(new Response(email, { status: 403 })).mockRejectedValueOnce(new Error(link));
    expect(await deliverStudioInvite(email, link)).toBe("failed");
    expect(await deliverStudioInvite(email, link)).toBe("failed");
    expect(warn.mock.calls).toEqual([
      ["studio_invite_mail_failed", { status: 403 }],
      ["studio_invite_mail_failed", { reason: "network_or_timeout" }],
    ]);
  });
});
