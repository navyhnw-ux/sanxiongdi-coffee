import { describe, expect, it } from "vitest";
import {
  generateInviteToken,
  hashInviteToken,
  inviteExpiresAt,
} from "./invite-token";

describe("invite-token", () => {
  it("hashes tokens stably and uniquely", () => {
    const a = generateInviteToken();
    const b = generateInviteToken();
    expect(a.token).not.toEqual(b.token);
    expect(a.tokenHash).toEqual(hashInviteToken(a.token));
    expect(a.tokenHash).not.toEqual(b.tokenHash);
    expect(a.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("sets expiry in the future", () => {
    const exp = inviteExpiresAt(7);
    expect(exp.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
  });
});
