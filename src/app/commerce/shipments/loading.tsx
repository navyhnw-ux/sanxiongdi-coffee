export default function ShipmentsLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-4">
      <div className="h-8 w-24 animate-pulse rounded bg-border/60" />
      <div className="h-40 animate-pulse rounded border border-border bg-border/30" />
      <p className="text-sm text-text-tertiary">加载发货单…</p>
    </div>
  );
}
