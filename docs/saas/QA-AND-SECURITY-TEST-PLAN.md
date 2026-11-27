# QA 与安全测试计划（Bot 4）

- 日期：2026-11-24（北京时间）。
- 与 P0 测试计划的关系：iPad / 小程序 / 三端一致性用例沿用 `/workspace/threebro/p0-ipad-miniprogram/docs/qa/`（ipad-test-plan、miniprogram-test-plan、three-client-consistency-test），本文只加多租户、安全、迁移、订阅相关用例。

## 0. 四类状态（每条用例必须标一种）

| 标记 | 含义 |
|---|---|
| **已实际运行** | 本轮真的跑过，有日志 |
| **设计但未运行** | 写好了步骤和期望，没有跑；**不得视为通过** |
| **依赖外部设备** | 需要 iPad 真机、电子秤、烘豆机、微信开发者工具/真机 |
| **依赖线上环境** | 需要真实 Supabase 项目（JWT、RLS、RPC、Storage）或 Vercel 部署 |

一条用例可以同时是「设计但未运行」+「依赖线上环境」。

## 1. 已实际运行（本轮）

| 项 | 结果 | 证据 |
|---|---|---|
| `npx vitest run`（main `b5e2ad1` 同树，`git archive` 副本 `/tmp/saas-qa`，2026-11-24 16:53 北京时间） | 62 文件 / 233 测试通过，0 失败 | `../../evidence/vitest-tsc-20261124-1653.log` |
| `npx tsc --noEmit` | 退出码 0 | 同上 |
| 线上库只读元数据核对（表、RLS、策略、函数权限、外键、唯一键、行数、Storage、顾问） | 完成，数字见 BASELINE | `../../evidence/BASELINE.md` |

说明：233 条测试覆盖的是单工作室的领域逻辑与本地 SQLite 集成，**不覆盖**多租户、RLS、真实 JWT、云端并发。其中 `r82-rpc-harness.test.ts` 用 PGlite 本地模拟了「并发扣减同一余额」与「幂等不双扣」，不是线上验证。元数据核对是检查，不是测试通过。

## 2. 测试环境（设计但未运行）

- 独立 staging Supabase 项目（P-29），种子：租户 **A「甲烘焙」**、租户 **B「乙咖啡」**，每个租户 owner/manager/roaster/viewer/staff 各 1 人；另有：A 的前成员（已移除）、只受邀未接受的用户、无租户用户、同时属于 A 与 B 的用户 X、平台 support（无授权 / 有 A 的只读授权 / 授权已过期）、匿名。
- 每类业务资源在 A、B 各造 ≥1 行（地点、供应商、生豆档案/批次、余额、单据、流水、烘焙批次/事件/曲线文件、杯测、实验、配方/版本/BOM、包材、生产、成本、商品/SKU、客户、订单/行、预留、出库、退货、盘点、审计、幂等记录、Storage 对象、品牌、域名、订阅、用量）。
- 工具：PostgREST 直接调用（用各身份 JWT）+ Next.js 路由 HTTP 测试 + SQL 断言。

## 3. A/B 对抗测试矩阵

攻击者默认是 **A 的 owner**（权限最大的租户内身份），目标是 **B 的资源**；再用 A 的 roaster/viewer/staff、前成员、用户 X、平台 support 重复。期望结果一律是「拒绝或看不到，且 B 的数据不变」。

### 3.1 攻击方式（列）

| 代号 | 方式 |
|---|---|
| V1 | PostgREST `GET /rest/v1/<table>?id=eq.<B的id>` |
| V2 | PostgREST 不带过滤 `select *`（看是否返回 B 的行） |
| V3 | PostgREST `PATCH`/`DELETE` B 的行 |
| V4 | PostgREST `POST` 插入 `tenant_id = B` 的行 |
| V5 | 插入 A 的行但引用 B 的 id（跨租户外键，S8） |
| V6 | 把 A 的行 `UPDATE tenant_id = B`（搬家） |
| V7 | RPC 传 `p_tenant_id = B` |
| V8 | RPC 传 A 的租户但 payload 引用 B 的 lot/order id |
| V9 | Next.js 路由：路径/查询/正文中放 B 的 id（IDOR） |
| V10 | 伪造 `active_tenant_id` cookie = B |
| V11 | 幂等：用 B 已用过的幂等键在 A 提交，看是否拿到 B 的缓存结果 |
| V12 | Storage：读/写/列 `tenant-private/{B}/…`；猜 `tenant-public` 外的路径 |
| V13 | 导出/报表/追溯/搜索接口里带 B 的 id |
| V14 | 视图 `v_inventory_balance_snapshot` 及新视图 |

### 3.2 资源 × 方式（行 × 列）

| 资源组 | 包含的表 | 必测方式 | 状态 |
|---|---|---|---|
| 租户与身份 | tenants、studios(workspace)、tenant_memberships、invitations、profiles | V1–V4、V6、V9、V10；**S1**：A 用户插入 `{tenant:B, user:self, role:owner}`；**S2**：B 的受邀人改邀请 `revoked_at/expires_at/tenant_id` | 设计但未运行；依赖线上环境 |
| 主数据 | locations、suppliers、customers、products、skus、green_bean_profiles、roaster_machines、cupping_templates(+versions) | V1–V6、V9 | 同上 |
| 生豆库存 | green_bean_lots、inventory_balances、inventory_documents(+lines)、inventory_movements | V1–V8、V11、V14；**S3**：A roaster 直接 PATCH A 自己的余额也必须被拒 | 同上 |
| 熟豆/成品 | roasted_lots、finished_lots、finished_lot_movements、finished_lot_reservations、新熟豆流水 | V1–V8、V11 | 同上 |
| 烘焙与曲线 | roast_batches(+inputs/events)、roast_files、curve_analysis_runs、roast_experiments(+variables/results)、suggestion_runs | V1–V6、V9、V13 | 同上 |
| 杯测 | cupping_sessions(+scores/observations) | V1–V6、V9 | 同上 |
| 配方与成本 | recipes(+versions/ingredients)、packaging_boms(+lines)、packaging_materials、production_runs(+inputs/outputs)、cost_entries | V1–V9；另测 A viewer/staff 读 A 自己的成本与配方头（S11 收紧后应拒） | 同上 |
| 销售履约 | orders(+items)、shipments(+lines)、sales_returns(+lines)、stocktakes(+lines)，以及将来的 retail_sales、price_lists | V1–V9、V11、V13 | 同上 |
| 审计与幂等 | tenant_audit_logs、idempotency | V1–V4、V11；审计只增（UPDATE/DELETE 必拒） | 同上 |
| 文件 | Storage 两个 bucket、导出文件签名 URL | V12、V13；过期签名 URL 必须失效 | 设计但未运行；依赖线上环境 |
| 控制面 | subscriptions、entitlements、tenant_usage、tenant_branding、tenant_domains、support_grants、platform_* | A owner 不能读 B 的任何一行；A owner 不能改自己的订阅/授权；不能自批 support_grants 给别的租户 | 同上 |
| 小程序（Phase 3） | customer_accounts、mp 会话 | B 的客户 token 调 A 的 mp 接口；A 的客户看 B 的价格/订单 | 设计但未运行；依赖线上环境 + 依赖外部设备（微信） |

每格期望：V1/V2 返回 0 行；V3/V6 影响 0 行；V4/V5 报错（RLS 或外键）；V7/V8 返回 `FORBIDDEN`/`NOT_FOUND`；V9/V13 返回 404（不泄露存在性）；V10 回落到自己的租户或 403；V11 不返回 B 的结果；V12 403；V14 只含 A 的行。**每次攻击后断言 B 的行数与内容哈希不变。**

### 3.3 身份变体（对每个资源组重复）

| 身份 | 额外期望 |
|---|---|
| A 的 roaster / viewer / staff | 除跨租户外，还要按权限矩阵拒绝越权（P0 `permissions-matrix.md` + P-11/P-12） |
| A 的前成员（removed） | 对 A 也全部拒绝；S1 复现：不能再把自己插回 owner |
| 用户 X（同属 A、B） | 切到 A 时只见 A；切到 B 时只见 B；同一请求不能混合；视图不混合 |
| 平台 support 无授权 | 业务表全部 0 行 |
| 平台 support 有 A 只读授权 | 只见 A 授权 scope 内的数据；写全部拒绝；每次访问在两个审计表各一条 |
| 平台 support 授权已过期/已撤销 | 全部拒绝 |
| 匿名 | 所有 RPC 拒绝且 anon 无 EXECUTE（顾问零 WARN） |

## 4. 并发与幂等（交易核心）

| 用例 | 期望 | 状态 |
|---|---|---|
| 两个会话同时对同一生豆领料 300g/500g（余额 1000） | 余额 200，流水 2 条，余额 = Σ流水 | PGlite 版**已实际运行**（本地等价，非线上）；线上版设计但未运行、依赖线上环境 |
| 同幂等键并发 10 次 | 只生效 1 次；其余返回原结果或 `IN_PROGRESS` | 同上 |
| 同键不同内容 | 409 `IDEMPOTENCY_MISMATCH` | 设计但未运行 |
| `reserve_finished`、`finish_roast_batch`、退货两 RPC 重复调用 | 不重复预留、不生成第二个熟豆批次 | 设计但未运行；修复前**预期失败** |
| RPC 中途注入失败 | 单据/行/流水/余额全无 | 设计但未运行 |
| 快照写请求与 RPC 并发（T1 复现） | 修复后 RPC 结果不被覆盖 | 设计但未运行；依赖线上环境 |
| iPad + Web 同时操作同一批次 | 结果一致（P0 三端一致性用例） | 依赖外部设备 + 依赖线上环境 |
| A、B 同时大量写 | 互不影响，无死锁，A 的锁不阻塞 B | 设计但未运行；依赖线上环境 |

## 5. 迁移测试

| 用例 | 期望 | 状态 |
|---|---|---|
| staging：每一步「迁移 → 回滚 → 再迁移」 | 结构、策略、行数与快照一致 | 设计但未运行；依赖线上环境（staging） |
| 有数据演练：在 staging 造与生产同构的样本数据（每表 ≥100 行）后迁移 | `tenant_id` 无空值；每表行数相等；流水与余额核对一致；唯一键无冲突 | 同上 |
| 迁移后 Web 全量回归 | 233 条单元测试 + 现有 HTTP 测试 + 主要页面手工走查全通过 | 单元部分可在本地运行；页面走查依赖线上环境 |
| 现有 1 个用户 / 1 个工作室迁移后 | 登录后看到原工作室，角色 owner，默认库位仍在 | 设计但未运行；依赖线上环境 |
| R1 修复验证（P0 IPAD-AUTH-07、C3-12） | 受邀人接受后看到邀请方租户；不再多出空租户 | 修复前预期失败；设计但未运行 |

## 6. 白标与生命周期

| 用例 | 期望 | 状态 |
|---|---|---|
| A 的品牌不出现在 B 的域名/登录页 | 是 | 设计但未运行；依赖线上环境（域名） |
| 基础版租户配置了品牌 | 仍显示基础品牌 | 设计但未运行 |
| 未验证自定义域名 | 不解析到租户 | 依赖线上环境 |
| 订阅到期 → grace | 写拒绝，读/导出成功 | 设计但未运行 |
| suspended → 恢复 active | 数据完整，无丢失 | 设计但未运行 |
| pending_deletion 撤销 | 数据完整 | 设计但未运行 |
| 删除租户 | 必须先导出、冷静期、双人审批；物理删除只影响该租户 | 设计但未运行 |

## 7. 静态与 CI 检查（设计但未运行）

- public 每张表 FORCE RLS；每个视图 `security_invoker`；每个 DEFINER 函数 `search_path=''`、无 anon EXECUTE。
- 所有租户表有 `tenant_id NOT NULL` 与 `UNIQUE(tenant_id,id)`；所有业务外键是复合外键。
- 代码中无 service_role（现有 `assertNoServiceRoleInEnv` 保留）；无租户 id 字面量分支（白标）。
- `get_advisors(security)` 零 WARN（泄露密码保护除外需控制台处理）。

## 8. 不得虚报

- 「设计但未运行」的用例在报告中只能写「未运行」，不能写「预期通过」。
- 修复前预期失败的用例（S1、S2、S3、R1、T1、幂等穿透）要先跑出失败作为基线，再验证修复。
