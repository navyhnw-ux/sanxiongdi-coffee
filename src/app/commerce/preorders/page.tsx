import { PreorderDesk } from "@/components/commerce/preorder-desk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default function CommercePreordersPage() {
  return <PreorderDesk mode="web" />;
}
