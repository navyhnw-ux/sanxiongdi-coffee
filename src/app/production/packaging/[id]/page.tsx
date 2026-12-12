import { FinishedLotLineage } from "@/components/recipe/finished-lot-lineage";

export const dynamic = "force-dynamic";

export default async function PackagingLotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FinishedLotLineage id={id} backHref="/production/packaging" />;
}
