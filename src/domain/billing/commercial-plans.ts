/**
 * Commercial V1 product specification. This is an isolated candidate contract,
 * NOT the current live permission model and never a source of payment truth.
 * Provider offer/amount and server-side authorization must be independently verified.
 */
export const COMMERCIAL_PLAN_CODES = ["free", "lite", "professional", "business"] as const;
export type CommercialPlanCode = typeof COMMERCIAL_PLAN_CODES[number];
export type CommercialPeriod = "monthly" | "yearly";
export type FeatureLevel = "unavailable" | "basic" | "included" | "optional";
export const COMMERCIAL_FEATURES = ["greenBeans", "roastRecords", "curveAnalysis", "cupping",
  "cloudSync", "basicExport", "inventory", "roastLoss", "blendRecipes", "batchCost",
  "productionTasks", "orders", "customersWholesale", "ipadCounter", "scaleIntegration",
  "batchTrace", "labelPrinting", "profitAnalysis", "teamPermissions", "wechatStorefront",
  "multiWarehouse", "multiStore", "openApi", "brandDisplay"] as const;
export type CommercialFeature = typeof COMMERCIAL_FEATURES[number];

const F = {
  greenBeans: ["basic", "included", "included", "included"],
  roastRecords: ["basic", "included", "included", "included"],
  curveAnalysis: ["basic", "included", "included", "included"],
  cupping: ["basic", "included", "included", "included"],
  cloudSync: ["included", "included", "included", "included"],
  basicExport: ["included", "included", "included", "included"],
  inventory: ["unavailable", "included", "included", "included"],
  roastLoss: ["unavailable", "included", "included", "included"],
  blendRecipes: ["unavailable", "included", "included", "included"],
  batchCost: ["unavailable", "included", "included", "included"],
  productionTasks: ["unavailable", "unavailable", "included", "included"],
  orders: ["unavailable", "unavailable", "included", "included"],
  customersWholesale: ["unavailable", "unavailable", "included", "included"],
  ipadCounter: ["unavailable", "unavailable", "included", "included"],
  scaleIntegration: ["unavailable", "unavailable", "included", "included"],
  batchTrace: ["unavailable", "unavailable", "included", "included"],
  labelPrinting: ["unavailable", "unavailable", "included", "included"],
  profitAnalysis: ["unavailable", "unavailable", "included", "included"],
  teamPermissions: ["unavailable", "unavailable", "basic", "included"],
  wechatStorefront: ["unavailable", "unavailable", "optional", "included"],
  multiWarehouse: ["unavailable", "unavailable", "unavailable", "included"],
  multiStore: ["unavailable", "unavailable", "unavailable", "included"],
  openApi: ["unavailable", "unavailable", "unavailable", "included"],
  brandDisplay: ["unavailable", "unavailable", "unavailable", "included"],
} as const satisfies Record<CommercialFeature, readonly [FeatureLevel, FeatureLevel, FeatureLevel, FeatureLevel]>;

type Plan = {
  label: string;
  monthlyMinor: number;
  yearlyMinor: number;
  members: number;
  workspaces: number;
  greenBeanLimit: number | null;
  monthlyRoastLimit: number | null;
};
export const COMMERCIAL_PLANS = {
  free: { label: "Free 探索版", monthlyMinor: 0, yearlyMinor: 0, members: 1, workspaces: 1, greenBeanLimit: 10, monthlyRoastLimit: 10 },
  lite: { label: "Lite 个人版", monthlyMinor: 3900, yearlyMinor: 39800, members: 1, workspaces: 1, greenBeanLimit: null, monthlyRoastLimit: null },
  professional: { label: "Pro 专业版", monthlyMinor: 9900, yearlyMinor: 99800, members: 5, workspaces: 1, greenBeanLimit: null, monthlyRoastLimit: null },
  business: { label: "Business 商业版", monthlyMinor: 29900, yearlyMinor: 299800, members: 15, workspaces: 3, greenBeanLimit: null, monthlyRoastLimit: null },
} as const satisfies Record<CommercialPlanCode, Plan>;
export const RECOMMENDED_COMMERCIAL_PLAN: CommercialPlanCode = "professional";
export function commercialFeatureLevel(plan: CommercialPlanCode, feature: CommercialFeature): FeatureLevel {
  const index = { free: 0, lite: 1, professional: 2, business: 3 } as const;
  return F[feature][index[plan]];
}
/** Marketing price only; not an invoice, provider offer or entitlement grant. */
export function advertisedPriceMinor(plan: CommercialPlanCode, period: CommercialPeriod): number {
  return COMMERCIAL_PLANS[plan][period === "monthly" ? "monthlyMinor" : "yearlyMinor"];
}
export const COMMERCIAL_ADDONS = {
  wechatStorefront: { priceMinor: 59900, period: "yearly", startingAt: false },
  separateBrandMenu: { priceMinor: 29900, period: "yearly", startingAt: false },
  aiRoastAssistant: { priceMinor: 1900, period: "monthly", startingAt: true },
  additionalWorkspace: { priceMinor: 49900, period: "yearly", startingAt: false },
  historicalMigration: { priceMinor: 29900, period: "once", startingAt: true },
  remoteSetupTraining: { priceMinor: 39900, period: "once", startingAt: false },
  brandedMiniProgram: { priceMinor: 299900, period: "once", startingAt: true },
} as const;
