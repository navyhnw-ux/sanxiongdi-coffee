# 上线候选执行清单

基础依赖见 [RC 建单契约](STAGING-RC-ORDER-CONTRACT.md)。OS 仓库无根级 PLAN.md，官网原计划为 coffee-beans-website 的 PLAN.md，平台执行以 Issue #18 和本清单为准。

| 工作线 | 当前证据 | 剩余验收 |
| --- | --- | --- |
| #19 API 和迁移 | 基线 a475bd4，CI 47855029828 通过，Staging 迁移历史此前读回 22 条一致 | 双连接并发及生产候选审核 |
| #23 QA 隔离 | 54f448a，QA 入口、网关、BFF 35 项本机用例通过。既有部署证据为 BFF 匿名 401、网关错误凭据 403 | 通过安全渠道访问已授权入口，确认专用测试工作室和成员。当前授权不允许写入 Staging |
| #21 iPad | 0827d8f 上的独立分支 codex/ipad-counter-replay，5d0ae70，建单快照与原样重试 | 与受保护接口验收同单恢复，含确认、预留和出库；iPad、秤和标签真机 |
| #22 微信 | 7a50413 上的独立分支 codex/wechat-brand-media，c7b31b9，官网 4b943b0 的 16 款 48 张 WebP，18 项领域测试、H5 和 WeChat 构建 | 微信真机、真实认证、支付与售后。示意图以审核后的实拍逐步替换 |
| #24 设计规范 | b0a7ca5 与现有候选保持独立 | 按授权后的集成版本验收横屏、手机与桌面，覆盖键盘、触控、对比度 |
| 官网 | 品牌图集源 4b943b0、映射 brand-preview/bean-image-map.json | 确认正式部署候选及素材权利 |
| 本地同批次闭环 | 在内存 SQLite 中，实际业务服务执行采购收货、质量放行、领料、烘焙、杯测、包装、SKU 映射、消费者销售、履约；核对库存、成本、重试和内部溯源 | 三端真实设备和 HTTP 联调。公开批次仍需独立审批验证 |

本地闭环由 `src/services/cupping-service.integration.test.ts` 的同批次用例覆盖，使用合成数据。预期包装 4 袋，单袋成本 2350 分，发货 2 袋后余 2 袋、预留 0，支付保持 offline_pending。测试关库即清理。带键建单、角色与事务专项见 `src/db/order-create-rpc.test.ts`。

集成需单独获准。#21 与 #22 的后续提交各基于原 PR，等 #23 获接受后才进入集成候选。先确认 #23 的正向请求和双租户隔离，再获准创建测试库存。正式合并、数据库写入、域名切换和上线审批分别处理。

## V1.0 冲刺验收

| 层级 | 实测结果 | 证据 |
| --- | --- | --- |
| 统一 RC 基线 | `bb5e247` 完整 CI 通过；本地 Vitest 105 文件、474 用例通过 | [CI 48982292632](https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/48982292632) |
| Auth V3 迁移 | 隔离 PostgreSQL 16 空应用模式按序执行 25 个迁移，重新核对租户及生命周期 | [数据库验收脚本](../scripts/check-auth-v3-postgres.sql) |
| Auth V3 注册和审批 | Chromium、GoTrue、PostgREST、Mailpit 实测注册和验证邮件、拒绝后再提交、并发审批、相同邀请并发接受、跨工作室及平台角色隔离 | [浏览器验收脚本](../scripts/verify-auth-v3-browser.mjs) |
| 权限、席位和会话 | 两个数据库连接各自执行审批和邀请重试，仅产生一次审计；真实 PostgREST 验证跨工作室读、写和删除、成员额度竞争及已停用成员旧令牌拒绝 | [PostgreSQL 验收](../scripts/check-auth-v3-postgres.sql) · [PostgREST 验收](../scripts/check-auth-v3-postgrest.mjs) |
| 所有者初始化 | 在隔离既有工作室执行只读预演和重复绑定。生产已做只读核对，目标为现有已验证 Owner 与原工作室 UUID | [Bootstrap 与回滚](authentication/v3-database.md) |

生产审批须核对实际迁移历史、原成员及内部授权快照、工作室展示名变更、回滚路径及现场设备验收。真实收费保持关闭，正式数据库变更、正式域名切换及主分支合并另行审批。
