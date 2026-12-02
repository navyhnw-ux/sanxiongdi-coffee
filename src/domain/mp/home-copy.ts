import { MENU_LABEL, MENU_PRODUCTS, PREBAKE_NOTE, REST_GUIDANCE, toPublicCatalogItem } from "./menu-catalog";
import type { MenuProduct } from "./menu-catalog";

/** 首页文案只转述售价清单和已定的首页重点，不另写商品事实。 */
export function menuHomeContent(products: readonly MenuProduct[] = MENU_PRODUCTS) {
  return {
    menuLabel: MENU_LABEL,
    title: "三兄弟咖啡",
    story: "烘焙归于热力学，风味顺应四季。",
    prebakeNote: PREBAKE_NOTE,
    guidance: REST_GUIDANCE,
    blocks: [
      { id: "seasonal", title: "应季鲜豆" },
      { id: "roast", title: "自家烘焙" },
      { id: "lot", title: "小批次" },
    ],
    products: products.map(toPublicCatalogItem),
  };
}
