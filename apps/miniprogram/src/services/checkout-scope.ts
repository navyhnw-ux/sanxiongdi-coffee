import { loadSession } from "./session";
import { storefrontStorageKey } from "./storefront";

// Reuse the original key so that orders interrupted before an upgrade remain recoverable.
export function checkoutScope() {
  const session = loadSession();
  return session ? storefrontStorageKey(`mp-checkout-v1:${TARO_APP_API_BASE}:${session.account.id}`) : null;
}
