import { Children, isValidElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import VerifyEmailPage from "./page";

const auth = vi.hoisted(() => ({ verifyOtp: vi.fn(), exchangeCodeForSession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ auth }) }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));

const next = "/invite/accept?token=" + "t".repeat(43);
const secret = "a".repeat(36);
type Action = (body: FormData) => Promise<never>;
function findForm(tree: ReactNode): Action | undefined {
  for (const child of Children.toArray(tree)) {
    if (!isValidElement<{ action?: Action; children?: ReactNode }>(child)) continue;
    if (child.type === "form") return child.props.action;
    const action = findForm(child.props.children);
    if (action) return action;
  }
}
const open = async (params: Record<string, string>) =>
  findForm(await VerifyEmailPage({ searchParams: Promise.resolve({ next, ...params }) }));

beforeEach(() => vi.resetAllMocks());

it.each(["token_hash", "code"])("waits through scanner GETs for %s and retains the invite on confirmation", async (key) => {
  const params = { [key]: secret };
  await open(params);
  const submit = await open(params);
  expect(auth.verifyOtp).not.toHaveBeenCalled();
  expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  const provider = key === "code" ? auth.exchangeCodeForSession : auth.verifyOtp;
  provider.mockResolvedValueOnce({ data: { session: {} }, error: null })
    .mockResolvedValueOnce({ data: { session: null }, error: { code: "otp_expired" } });
  const form = new FormData();
  form.set(key === "code" ? key : "token", secret);
  form.set("next", next);
  await expect(submit!(form)).rejects.toThrow(next);
  expect(provider).toHaveBeenCalledWith(key === "code" ? secret : { token_hash: secret, type: "email" });
  await expect(submit!(form)).rejects.toThrow("/login?next=" + encodeURIComponent(next) + "&mode=password&email_return=link");
});

it("fails closed on mixed and duplicated credentials and external returns", async () => {
  expect(await open({ code: secret, token_hash: secret })).toBeUndefined();
  const submit = await open({ code: secret });
  const body = new FormData();
  body.append("code", secret);
  body.append("code", secret);
  body.set("next", "//example.org");
  await expect(submit!(body)).rejects.toThrow("/login?next=%2F&mode=password&email_return=password");
  expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
});

it.each(["signup-confirmation", "magic-link"])("sends %s directly to the confirmation page", async (file) => {
  const { readFile } = await import("node:fs/promises");
  const html = await readFile("supabase/templates/" + file + ".html", "utf8");
  expect(html).toContain('href="{{ .SiteURL }}/auth/verify?token_hash={{ .TokenHash }}&amp;redirect_to={{ .RedirectTo }}"');
  expect(html).not.toContain("ConfirmationURL");
});
