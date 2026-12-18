import { afterEach, describe, expect, it } from "vitest";
import {
  getSupabasePublishableKey,
  getSupabaseUrl,
  isSupabaseConfigured,
  productionRequiresAuth,
} from "./env";

const KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
] as const;

describe("supabase env", () => {
  const saved: Record<string, string | undefined> = {};

  afterEach(() => {
    for (const key of KEYS) {
      if (key in saved) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
        delete saved[key];
      }
    }
  });

  function setEnv(key: (typeof KEYS)[number], value: string | undefined) {
    saved[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  it("无凭据时判定为未配置", () => {
    setEnv("NEXT_PUBLIC_SUPABASE_URL", undefined);
    setEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", undefined);
    setEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", undefined);
    expect(isSupabaseConfigured()).toBe(false);
  });

  it("URL + publishable key 判定为已配置", () => {
    setEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    setEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    setEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", undefined);
    expect(getSupabaseUrl()).toBe("https://example.supabase.co");
    expect(getSupabasePublishableKey()).toBe("sb_publishable_test");
    expect(isSupabaseConfigured()).toBe(true);
  });

  it("兼容 anon key 旧名", () => {
    setEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    setEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", undefined);
    setEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "eyJhbGciOi.test");
    expect(getSupabasePublishableKey()).toBe("eyJhbGciOi.test");
    expect(isSupabaseConfigured()).toBe(true);
  });
});

describe("production authentication configuration", () => {
  it("never enables the isolated SQLite preview on Vercel production", () => {
    expect(productionRequiresAuth({ NODE_ENV: "production", VERCEL_ENV: "production", COFFEE_RUNTIME_MODE: "isolated-preview" })).toBe(true);
    expect(productionRequiresAuth({ NODE_ENV: "development", COFFEE_RUNTIME_MODE: "production" })).toBe(true);
  });

  it("requires explicit isolation to use SQLite with a production build", () => {
    expect(productionRequiresAuth({ NODE_ENV: "production" })).toBe(true);
    expect(productionRequiresAuth({ NODE_ENV: "production", COFFEE_RUNTIME_MODE: "isolated-preview" })).toBe(false);
    expect(productionRequiresAuth({ NODE_ENV: "test" })).toBe(false);
  });
});
