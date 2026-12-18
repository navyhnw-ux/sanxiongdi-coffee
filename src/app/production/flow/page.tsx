import { notFound } from "next/navigation";
import { ProductionFlowOverview } from "@/components/flow/production-flow-overview";

export const runtime = "nodejs";

export default function ProductionFlowPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <ProductionFlowOverview />;
}
