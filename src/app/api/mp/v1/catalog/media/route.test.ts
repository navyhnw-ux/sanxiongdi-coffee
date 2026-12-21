import { afterEach, expect, it, vi } from "vitest";
import { MENU_PRODUCTS } from "@/domain/mp/menu-catalog";
import { GET } from "./route";

afterEach(() => vi.unstubAllEnvs());

it("returns the official seven products and exactly 42 ordered media positions", async () => {
  vi.stubEnv("TARO_APP_DETAIL_ROOT", "https://images.example.test/coffee/v12");
  const result = (await GET().json()).value;
  expect(result.products.map((item: { productId: string }) => item.productId))
    .toEqual(MENU_PRODUCTS.map(item => item.productId));
  const images = result.products.flatMap((item: { images: object[] }) => item.images);
  expect(new Set(images.map((image: { url: string }) => image.url)).size).toBe(42);
  expect(images[0]).toEqual({
    position: 1, assetKey: "rock_blend_1/01.webp",
    url: "https://images.example.test/coffee/v12/rock_blend_1/01.webp",
  });
  expect(JSON.stringify(result)).not.toContain("price");
});

it("exposes empty media positions when the release root is missing or invalid", async () => {
  vi.stubEnv("TARO_APP_DETAIL_ROOT", "https://images.example.test/coffee?token=private");
  const result = (await GET().json()).value;
  expect(result.products[0].images.map((image: { url: string | null }) => image.url))
    .toEqual(Array(6).fill(null));
});
