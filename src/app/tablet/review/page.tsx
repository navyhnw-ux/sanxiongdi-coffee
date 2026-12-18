import { notFound } from "next/navigation";
import { TabletSampleMark, TabletStatusBoard } from "@/components/tablet/tablet-states";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/form-alert";
import { SkeletonBlock } from "@/components/ui/skeleton-block";

/** 只用于核对界面状态。不是云端业务数据。 */
export default function TabletReviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <div className="flex flex-col gap-[var(--tablet-gap)]">
      <TabletSampleMark />
      <FormAlert tone="info" title="界面样本">
        下面每块都是固定文案，用来核对加载、空、权限、离线、过期和错误。不是云端炉温。
      </FormAlert>
      <SkeletonBlock className="h-11 w-full" />
      <EmptyState title="没有批次" description="这一组目前是空的。" />
      <FormAlert tone="danger" title="不能查看">
        角色无法确认，已停止显示批次和库存。
      </FormAlert>
      <FormAlert tone="warning" title="未登录">
        请先登录后再查看跟随数据。
      </FormAlert>
      <FormAlert tone="warning" title="网络断开">
        当前没有网络。已显示的数字不是最新炉温。
      </FormAlert>
      <FormAlert tone="warning" title="数据过期">
        已经有一会儿没有成功刷新。
      </FormAlert>
      <FormAlert tone="danger" title="暂时读不到数据">
        读取失败。没有改看其他工作室。
      </FormAlert>
      <EmptyState title="没有可信曲线" description="云端还没有这条批次的曲线。这里不显示炉温。" />
      <TabletStatusBoard
        workspace="界面样本"
        identity="样本账号"
        role="未知"
        connection="网络断开"
        connectionTone="hold"
        lastSuccessAt="2026-11-29T09:00:00.000Z"
        lastDataAt="2026-11-29T08:40:00.000Z"
        stale
      />
    </div>
  );
}
