import { TabletNotice, TabletStatusLine } from "@/components/tablet/tablet-states";

/** 只用于核对界面状态。不是云端业务数据。 */
export default function TabletReviewPage() {
  return (
    <div className="flex flex-col gap-[var(--tablet-gap)]">
      <TabletNotice
        title="界面状态样本"
        body="下面每块都是固定文案，用来核对加载、空、权限、离线、过期和错误。不是云端炉温，也没有写入口。"
      />
      <TabletNotice title="正在加载" body="正在确认工作室与角色，尚未显示业务数据。" />
      <TabletNotice title="没有批次" body="这一组目前是空的。" />
      <TabletNotice title="权限不足或角色未知" body="已停止显示业务数据，也不会提供写入口。" tone="danger" />
      <TabletNotice title="未登录" body="请先登录后再查看跟随数据。" />
      <TabletNotice title="网络断开" body="浏览器报告离线。停止把已有数字当成当前炉温。" tone="warn" />
      <TabletNotice
        title="数据过期"
        body="超过刷新周期仍没有新的成功响应。"
        tone="warn"
      />
      <TabletNotice title="服务端错误" body="读取失败。没有改用其他工作室的数据。" tone="danger" />
      <TabletNotice title="没有可信曲线" body="云端还没有曲线快照。这里不显示伪造的实时炉温。" />
      <TabletStatusLine
        online={false}
        lastSuccessAt="2026-11-29T09:00:00.000Z"
        lastDataAt="2026-11-29T08:40:00.000Z"
        stale
      />
    </div>
  );
}
