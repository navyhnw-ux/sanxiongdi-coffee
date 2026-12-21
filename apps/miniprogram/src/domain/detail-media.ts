export const DETAIL_PRODUCT_IDS = [
  "rock_blend_1", "rock_blend_2", "spark_blend", "kitano_blend",
  "ethiopia_sidama", "ethiopia_yirgacheffe", "blind_box",
] as const;

export function detailImageManifest(root: string | undefined) {
  const verifiedRoot = root && /^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(root) ? root : null;
  return {
    version: 1,
    products: DETAIL_PRODUCT_IDS.map(productId => ({
      productId,
      images: Array.from({ length: 6 }, (_, index) => {
        const position = index + 1;
        const assetKey = `${productId}/0${position}.webp`;
        return { position, assetKey, url: verifiedRoot ? `${verifiedRoot}/${assetKey}` : null };
      }),
    })),
  };
}
