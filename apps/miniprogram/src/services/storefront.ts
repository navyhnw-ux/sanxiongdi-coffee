import Taro from "@tarojs/taro";

const STOREFRONT_KEY = "mp-storefront-v1";
const STOREFRONT = /^[A-Za-z0-9_-]{1,96}$/;
const INVALID_STOREFRONT = "!";
let entrance: string | null | undefined;

export function currentStorefront(): string | null {
  if (entrance !== undefined) return entrance;
  try {
    const value: unknown = Taro.getStorageSync(STOREFRONT_KEY);
    return typeof value === "string" && STOREFRONT.test(value) ? value : null;
  } catch {
    return null;
  }
}

/** A shop QR opens the home path. Trace QR paths never change the shopping context. */
export function selectStorefrontEntrance(path: string, query: Record<string, unknown>): void {
  if (!/^\/?pages\/home\/index$/.test(path)) return;
  const scene = typeof query.scene === "string" ? query.scene : "";
  let sceneStore: string | undefined;
  if (/^store(?::|%3A)/i.test(scene)) {
    try {
      sceneStore = decodeURIComponent(scene).slice("store:".length);
    } catch {
      sceneStore = INVALID_STOREFRONT;
    }
  }
  const hasStore = Object.prototype.hasOwnProperty.call(query, "storefront");
  if (!hasStore && sceneStore === undefined) return;
  const value = hasStore ? query.storefront : sceneStore;
  entrance = typeof value === "string" && STOREFRONT.test(value) &&
    (!hasStore || sceneStore === undefined || sceneStore === value)
    ? value : INVALID_STOREFRONT;
  if (entrance !== INVALID_STOREFRONT) {
    try {
      Taro.setStorageSync(STOREFRONT_KEY, entrance);
    } catch {
      // Use the validated context in memory when storage is unavailable.
    }
  }
}

export function storefrontStorageKey(key: string, storefront = currentStorefront()): string {
  return storefront ? `${key}:${storefront}` : key;
}

export function storefrontPath(path: string, storefront: string | null): string {
  if (!storefront) return path;
  return `${path}${path.includes("?") ? "&" : "?"}storefront=${encodeURIComponent(storefront)}`;
}
