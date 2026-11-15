import { createHash, randomBytes } from "node:crypto";

/** Opaque invite token for URL; only the hash is stored. */
export function generateInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInviteToken(token) };
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function inviteExpiresAt(days = 7): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
