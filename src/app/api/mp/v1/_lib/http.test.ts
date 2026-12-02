import { afterEach, describe, expect, it } from "vitest";
import { previewPersistenceUnavailable } from "./http";

const originalNodeEnv = process.env.NODE_ENV;
const originalOverride = process.env.MP_ALLOW_EPHEMERAL_PERSISTENCE;
const env = process.env as Record<string, string | undefined>;

afterEach(() => {
  if (originalNodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = originalNodeEnv;
  if (originalOverride === undefined) delete env.MP_ALLOW_EPHEMERAL_PERSISTENCE;
  else env.MP_ALLOW_EPHEMERAL_PERSISTENCE = originalOverride;
});

describe("mini-program preview persistence guard", () => {
  it("fails closed in production with HTTP 503", async () => {
    env.NODE_ENV = "production";
    delete env.MP_ALLOW_EPHEMERAL_PERSISTENCE;

    const response = previewPersistenceUnavailable();

    expect(response).not.toBeNull();
    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toMatchObject({
      ok: false,
      error: { code: "CLOUD_STORAGE_REQUIRED" },
    });
  });

  it("allows the local preview store outside production by default", () => {
    env.NODE_ENV = "test";
    delete env.MP_ALLOW_EPHEMERAL_PERSISTENCE;

    expect(previewPersistenceUnavailable()).toBeNull();
  });

  it("can disable ephemeral persistence explicitly in non-production", () => {
    env.NODE_ENV = "development";
    env.MP_ALLOW_EPHEMERAL_PERSISTENCE = "0";

    expect(previewPersistenceUnavailable()?.status).toBe(503);
  });
});
