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

### 现场验收

- iPad 真机横屏使用操作者账号和隔离工作室。检查商品、规格、称重和结算三栏，插拔电子秤并分别测试不稳定读数、超公差、连接断开和重新连接。断网前发起测试单，切换工作室后确认原单无法自动提交。返回原工作室查单并用原幂等键重试，对照仓库余额和出库流水。
- 用实际标签打印机打印隔离批次。核对商品、批次、日期、重量和二维码。重复打印不应新建订单。扫码确认已发布批次对外可见，撤回后失效。
- 微信真机用获授权的测试 AppID 和独立店铺扫码。核对缺货时不能购买，隔离店铺的订单、购物车、会话及批次不会串用。执行下单、接单和发货，核对个人信息范围。支付测试须在沙箱。
- 上线前复核并发经营写入。兼容写桥的包装、预留、发货等操作与小程序事务争用同一批库存时，必须核对不会出现超卖、覆盖余额或部分写入。CI、浏览器和顺序实测不能替代该项。

### V1.0 同批次与异常路径记录

- 真实隔离 PostgreSQL、Auth、PostgREST 和 Chromium。Web 实际 HTTP 收货 10,000 g；iPad 请求领料 5,000 g、记录烘焙并得到熟豆 4,200 g；杯测放行后实际包装 4 袋。iPad 页面调用质检放行入口，一次事务写入包装成品和流水。
- 同一个成品 Lot 经 iPad 权限校验入口销售 1 袋，订单和出库重放返回原单。Web 订单列表读到该订单。小程序真实 Edge 处理器连接本地 PostgREST，使用合成消费者会话，校验库存不足、建单重放、商家接单和发货重放。最终实测在库 1、已放行 1、预留 0。付款为 offline_pending。
- 同批次复跑用 scripts/verify-v1-batch-local.mjs（Node --experimental-transform-types）。实体工作室数据均为本地合成。该脚本模拟秤输入及消费者登录，调用其余真实业务接口。测试工作室留在隔离库供复核。
- 真实会员闭环用 scripts/check-auth-v3-postgrest.mjs 验证 Free、一键试用、重复试用、到期保留历史和基础导出能力、到期禁写、仅平台管理员能授予内部 Business。签名测试账单、重复回调和退款使用独立测试库。支付机构的正式扣款未测试。
- 断网和过场恢复使用 Chromium 注入 HTTP 中断；已测本地浏览器重放和防切换混用路径。真机网络、蓝牙、实际秤和标签机在现场复验。
- 新迁移包含烘焙分析字段及工作室级成品放行 RPC。部署顺序为数据库迁移、应用、边缘函数，再验证隔离试点。兼容写桥仅发送变化行；同一行多路并发的原子性仍为上线审批项。

### 预览

- [Web 登录](https://c2e8079dafe08191b956d72e9e677a45--3000--preview.chatgpt.site/login)（Cloud 所有者入口；本地 Auth / 邮件验收脚本使用环回地址）。
- [小程序 H5](https://c2e8079dafe08191b956d72e9e677a45--3000--preview.chatgpt.site/wechat/)（只读合成订单演示）。直接连真实隔离处理器的 H5 截图另作验收证据。

## V1.0 Production RC 最终复测

- d026efa 替换柜台预留、取消、出库及确认的兼容写桥路径；在 PostgreSQL 中与微信零售共用成品行锁。真实浏览器/HTTP/Edge 的末袋竞争只产生一个有效预留。检查不足、同键重放、两边取消、预留释放及流水，末袋最终为在库 1 / 可售 1 / 预留 0。见[复测日志](release/v1/evidence/last-bag.log)。
- 认证及安全复测记录见 [Security Review](release/v1/SECURITY-REVIEW.md)。旧的现场设备与外设阻塞分别记录在真机指引。Storage 和 Realtime 正式配置检查仍属于上线前置审核。
- [上线审批与回滚](release/v1/PRODUCTION-APPROVAL.md) · [真机与体验版](release/v1/DEVICE-ACCEPTANCE.md) · [GitHub 验收证据](release/v1/evidence/README.md)。

## 托管 Staging 升级与复测

- [PR #29 集成、迁移历史、权限清理与真实托管回归](release/v1/STAGING-HANDOFF.md)。
