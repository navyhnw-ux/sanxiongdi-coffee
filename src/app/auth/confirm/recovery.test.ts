import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("recovery mail opens the application confirmation page before OTP exchange", () => {
  const html = readFileSync("supabase/templates/recovery.html", "utf8");
  expect(html).not.toMatch(/ConfirmationURL|RedirectTo|\/auth\/callback|\/auth\/v1\/verify/);
  const links = [...html.matchAll(/href="([^"]+)"/g)];
  expect(links).toHaveLength(1);
  const url = new URL(links[0][1].replace("{{ .SiteURL }}", "https://qa.invalid")
    .replace("{{ .TokenHash }}", "recovery-proof").replaceAll("&amp;", "&"));
  expect(url.href).toBe("https://qa.invalid/auth/confirm?token_hash=recovery-proof&type=recovery");
});
