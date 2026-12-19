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
