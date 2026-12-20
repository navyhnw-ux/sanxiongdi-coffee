# V1.1 候选验收

基线为 main `ba65771`。PR #34 的小程序候选构建改动已包含在基线。此分支合并设备 PR #38、支付预检 PR #39 和报价 UI PR #37。

| 项目 | 已验证 | 待验收 |
| --- | --- | --- |
| 只读采集 | 隔离 PostgreSQL 验证配对、心跳、幂等重传、冲突回滚、跨工作室拒绝、曲线存取 | 云端缺少本地 bridge 目录。HB Peak1 和其他机型待真机 |
| 设备中心 | Web/iPad 使用相同设备列表、登记和曲线组件 | 连接日志历史和多品牌实际连接参数由桥接端联调补充 |
| NowPay | 核对官方接口。17 项支付测试包含错误工作室、禁止传买家、Business 年档缺失拒绝 | 实际商户返回、自动授权、续费、订单对账、账户级工作室限额 |
| 套餐 UI | 托管 PR #37 Chromium 检查四卡边框一致、无阴影且仅一处推荐标签 | [桌面](evidence/pr37-pricing-desktop.png) · [移动](evidence/pr37-pricing-mobile.png) |
| 三端 | 服务层 102 项集成测试通过。小程序构建由 CI 验证 | 真实 iPad 外设、微信 AppID、体验环境与实机扫码验收 |

采集 API 见 [桥接契约](../../machine-bridge-v1.1.md)。支付预检仅在获批的隔离 Preview 与 Staging Supabase 配置下开放，触发条件见 [NowPay 核对](../../auth/NOWPAY-QUERY-PREFLIGHT.md)。保留正式支付审批。

PostgreSQL 已登记 Lite，并将 Free、Lite、Pro、Business 的现有成员邀请上限设置为 1、1、5、15。旧成员记录保留，内部授权沿用其原有规则。独立 PostgreSQL 复测验证 Free 与 Lite 拒绝新增成员，升级 Pro 后授权邀请可接受。Lite 默认沿用基础经营录入权限，柜台和小程序业务保持按相应套餐授权。

## 托管 Staging 复测

Staging 已安装设备采集和四档成员上限迁移，托管历史版本分别为 `20261219160434`、`20261219160435`。在迁移前完成同目标事务演练。到期权益回到 Free，过期日期仍可用于查看及后续续费。

候选应用 `80c5529` 的真实 GoTrue 与 PostgREST 实测通过独立设备账号登录、八字段采样、同键重发去重和未绑定批次拒绝。Web 和 iPad Chromium 使用同一组 16 点合成曲线，均返回 200 并显示采样。临时测试账号和工作室已删除。 [Web 设备页](evidence/bridge-web.png) · [iPad 设备页](evidence/bridge-ipad.png)

`80c5529` 本地通过 Typecheck、31 条迁移漂移检查、551 个应用测试、27 个小程序测试和 5 个小程序发布配置测试。Lint 有 3 项既有警告，无错误。Web、iPad、H5 和小程序构建由 GitHub CI 验证。 [CI](https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/50508458224)

## 设备连接记录

PR #41 部署 `2b89735` 的 Web 与 iPad 页面实际使用托管 Staging。Chromium 展开连接记录，两端均显示登记、首次收到心跳、恢复心跳三个合成事件。隔离数据库断言验证了连续心跳去重、停用记录及跨工作室拒绝。两个试验账号、工作室及事件均已清理。[Web 截图](evidence/history-web.png) · [iPad 截图](evidence/history-ipad.png)
