import { DEMO_LABEL, DEMO_PRODUCTS, toPublicCatalogItem } from "./demo-catalog";

/** 首页没有内容模型。V1 用静态文案 + 演示目录，不建 CMS。 */
export function demoHomeContent() {
  return {
    demo: true as const,
    demoLabel: DEMO_LABEL,
    title: "三兄弟咖啡",
    story:
      "应季鲜豆、自家烘焙、小批次。当前目录是演示数据，不是门店在售库存，图片位也不会用生成图冒充实物。",
    blocks: [
      {
        id: "seasonal",
        title: "应季鲜豆",
        body: "正式上架前，这里只展示标明「演示数据」的占位商品。",
      },
      {
        id: "roast",
        title: "自家烘焙",
        body: "烘焙参数、曲线和杯测记录不向顾客展示。",
      },
      {
        id: "lot",
        title: "小批次",
        body: "没有经确认的批次信息时，页面不显示烘焙日期或内部批号。",
      },
    ],
    products: DEMO_PRODUCTS.map(toPublicCatalogItem),
  };
}
