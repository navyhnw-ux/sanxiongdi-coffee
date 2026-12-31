import { beforeEach, expect, it, vi } from "vitest";
import { POST as create } from "./route";
import { POST as publish } from "./versions/[id]/publish/route";

const mock = vi.hoisted(() => ({
  active: vi.fn(),
  rpc: vi.fn(),
  open: vi.fn(() => ({ close() {} })),
  pull: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/lib/active-studio-context", () => ({ resolveActiveMembership: mock.active }));
vi.mock("@/lib/supabase/env", () => ({
  isSupabaseConfigured: () => true, assertNoServiceRoleInEnv() {},
}));
vi.mock("@/lib/supabase/server", () => ({
  getAuthUser: () => ({ id: "user" }),
  createServerSupabaseClient: () => ({ rpc: mock.rpc }),
}));
vi.mock("@/db/client", () => ({ openCloudScratchDatabase: mock.open }));
vi.mock("@/db/cloud-bridge", () => ({
  pullStudioData: mock.pull, captureStudioSnapshot: () => ({}), pushStudioData: vi.fn(),
}));
vi.mock("@/services/recipe-service", () => ({
  publishRecipeVersion: () => ({ ok: true, value: {} }),
  createRecipeWithVersion: () => ({ ok: true, value: {} }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mock.rpc.mockResolvedValue({ data: { studioId: "s", capabilities: { coreWrite: true } } });
});

const identity = (role: string) => ({ ok: true, role, studioId: "s", dataOwnerId: "owner" });
const request = () => new Request("https://example.invalid", {
  method: "POST",
  body: JSON.stringify({ recipeCode: "R", recipeName: "R", productionMode: "single",
    baseWeightGrams: 100, ingredients: [{}] }),
});
const version = () => publish(request(), { params: Promise.resolve({ id: "v" }) });

it.each(["roaster", "viewer"])("rejects %s before loading data", async (role) => {
  mock.active.mockResolvedValue(identity(role));
  expect((await create(request())).status).toBe(403);
  expect((await version()).status).toBe(403);
  expect(mock.open).not.toHaveBeenCalled();
});

it.each(["owner", "manager"])("rechecks %s membership and role on every request", async (role) => {
  mock.active.mockResolvedValue(identity(role));
  expect((await create(request())).status).toBe(201);
  expect((await version()).status).toBe(200);
  mock.active.mockResolvedValue(identity("roaster"));
  expect((await version()).status).toBe(403);
  expect(mock.pull).toHaveBeenCalledTimes(2);
});
