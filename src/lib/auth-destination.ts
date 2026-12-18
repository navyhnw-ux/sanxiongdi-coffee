import { safeLoginDestination } from "./login-flow";

/** Shared destination policy for account, invite, and login redirects. */
export function safeAuthDestination(input: string | null | undefined): string {
  return safeLoginDestination(input);
}
