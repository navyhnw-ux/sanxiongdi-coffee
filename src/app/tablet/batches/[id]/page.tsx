import { TabletBatchDetail } from "@/components/tablet/tablet-pages";

export default async function TabletBatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TabletBatchDetail batchId={id} />;
}
