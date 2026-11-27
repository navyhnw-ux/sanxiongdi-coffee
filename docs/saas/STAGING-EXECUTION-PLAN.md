# Three Brothers Coffee OS
# 最终架构决策记录（ADR）与下一阶段 Staging 执行任务书

- 版本：V1.2
- 更新日期：2026-11-26（北京时间）
- 基础版本：V1.1（保留原 ADR-001 至 ADR-008 与原有 Staging 授权边界）
- 项目：`navyhnw-ux/sanxiongdi-coffee`
- 审计基线：GitHub main `b5e2ad1db8436abaa0eb65be26e764f9a4b953d8`，tree `f3e42954069cfb60479c4dd7050e0ef5dbbf66a0`
- Supabase 项目：`ehtorkecueqatwympgsy`（生产项目；本任务书不授权对其写入）
- 依据：用户确认的六项架构决策；2026-11-24 P0 审计包中的 `ARCHITECTURE-DECISIONS.md`、`SAAS-GAP-REPORT.md`、`MULTI-TENANT-DATABASE-DESIGN.md`、`RLS-SECURITY-DESIGN.md`、`DATA-MIGRATION-PLAN.md` 与 `evidence/BASELINE.md`。

> 本文件将用户已批准的决策固化为 ADR，并授权准备及执行 Staging 环境内的演练任务。它**不授权**生产数据库写入、生产迁移、生产配置修改、生产部署、GitHub main 合并或真实客户数据导入。SQL 与迁移方案仍须在 staging 验证，不能将设计文档中的示意 SQL 直接执行。

---

# Part A — 架构决策记录（ADR）

## A1. 决策状态规则

- **ACCEPTED**：用户已明确接受，作为后续设计和实施约束。
- **PENDING**：审计文档提出但用户尚未明确裁决；Bot 不得把建议当成已批准决定。
- **STAGING-ONLY**：允许在独立 staging 环境演练；不代表允许生产执行。
- **PRODUCTION-APPROVAL-REQUIRED**：生产操作必须另行逐项取得用户明确批准。

## A2. 已批准决策

### ADR-001 — Tenant 与现有 studios 的关系

- 状态：**ACCEPTED**
- 决策：新建 `tenants` 作为 SaaS 租户实体；现有 `studios` 保留为 Workspace，不将 `studios` 直接改名或等同为 Tenant。
- Phase 1 约束：Tenant 与 Workspace 暂按一对一映射，但数据模型保留两个独立概念，为未来一租户多 Workspace 留出空间。
- 迁移方向：为现有 `studios` 增加 `tenant_id`；每个现有 studio 映射至一个 tenant。
- 不允许：删除或重命名 `studios` 来替代 `tenants`；在没有兼容层前批量改写现有路由。

### ADR-002 — 业务表增加 tenant_id

- 状态：**ACCEPTED**
- 决策：租户业务表增加 `tenant_id UUID NOT NULL`；保留 `studio_id`，其语义继续表示 Workspace。
- 目标：RLS、服务端租户校验、复合外键均以 `tenant_id` 为租户边界；`studio_id` 保留兼容现有 Workspace 业务语义。
- 迁移原则：先可空加列、回填、验证，再设 NOT NULL；对每张表执行行数、NULL、映射一致性检查。
- 不允许：仅把 `studio_id` 当作 tenant 键；前端传入的 tenant_id 直接作为授权依据。

### ADR-003 — owner_id 的兼容与退场

- 状态：**ACCEPTED**
- 决策：保留 `owner_id`，兼容旧本地 SQLite 模式和迁移过渡期；不再把 `owner_id` 作为 SaaS 跨租户业务唯一键。
- 唯一约束：逐步把业务唯一键从 `(owner_id, …)` 迁移为 `(tenant_id, …)`。
- 兼容要求：在本地 SQLite 和 cloud-bridge 切换完成前，不删除旧列及仍被本地模式依赖的旧约束；`owner_id` 在云端过渡完成后可标记 deprecated，是否最终删除需另行批准。
- 不允许：本阶段直接全表删除 `owner_id`；将 `owner_id` 误作真实操作人。

### ADR-004 — 当前租户解析方式

- 状态：**ACCEPTED**
- 决策：服务端使用 httpOnly Cookie 保存 `active_tenant_id`；每次请求都重新验证当前用户是否仍是该 Tenant 的有效成员，并检查角色/权限。
- 实现约束：建立统一服务端函数（建议命名 `getActiveMembership()`），由服务端会话、Cookie 与成员关系共同解析当前租户。
- Cookie 中的 tenant id 仅表示用户选择的上下文，不是授权凭证；不能仅凭 Cookie 放行。
- 不允许：从「第一条成员记录」自动推断当前租户；信任前端 payload、`user_metadata` 或未经验证的 URL 参数作为权限来源。

### ADR-005 — 安全修复先在 Staging 演练

- 状态：**ACCEPTED / STAGING-ONLY**
- 决策：先在独立 Staging 项目完成安全热修复、回归和回滚演练；生产修复必须另行审批。
- H1 目标范围沿用审计：S1、S2、S4、S6、S7、S13；泄露密码保护（S12）作为 Auth 控制台配置项单独验证。
- S3（余额表直接写权限）不能孤立提前撤销：必须与库存快照回写排除/替代方案同批，避免现有 Web 库存写入立即失效。
- 不允许：将“接受 Staging 演练”解释为“允许在生产执行”；未经单独批准修改生产 RLS、函数、Auth 配置或数据库授权。

### ADR-006 — 备份、Staging 与 PITR

- 状态：**ACCEPTED / STAGING-ONLY / PRODUCTION-APPROVAL-REQUIRED**
- 决策：真实客户数据进入前必须具备独立 Staging 环境，并准备支持 PITR 的备份恢复能力。
- 当前审计基线为 Supabase Free、无 PITR；因此真实客户数据上线前须重新评估并升级到包含所需 PITR 能力的套餐。套餐费用和升级动作须用户另行批准。
- Staging 演练前需建立可验证的逻辑备份、对象定义快照、策略/函数快照和恢复步骤。
- 生产数据不得未经脱敏直接复制到 Staging；优先使用 schema-only、合成数据或脱敏数据。

### ADR-007 — 多 Workspace 成员模型

- 状态：**ACCEPTED**
- 决策：一个 Auth 用户账号允许加入多个 Workspace；同一用户在不同 Workspace 中可以拥有不同角色和权限。
- 成员关系：以 `studio_members`（现有 Workspace 成员关系表；最终以实际 schema 核验为准）为 Workspace 级授权依据。不得以 `profiles`、`owner_id`、用户 metadata 或“最早一条成员记录”推断当前 Workspace。
- 注册规则：普通注册不自动创建空 Workspace。用户主动发起“创建工作室”流程时才创建 Tenant/Workspace；接受邀请的流程只加入邀请明确指定的 Workspace，不额外创建 Workspace。
- 邀请规则：邀请必须绑定目标 Workspace、邀请邮箱/身份、预期角色、有效期和状态；接受时在服务端原子验证邀请状态、身份匹配、目标 Workspace 与角色，重复接受必须幂等。RPC 返回的实际角色必须传回调用方。
- 当前 Workspace：用户登录后若有多个可用 Workspace，应提供明确选择；当前上下文通过 ADR-004 的服务端 httpOnly Cookie 管理。Cookie 只保存选择上下文，每次请求仍须校验 Auth session、Workspace 成员关系、Tenant 状态和权限。
- 数据隔离：Workspace 成员关系不能替代 Tenant 边界。每个请求必须同时解析当前 Workspace 所属 Tenant；业务数据查询同时受 `tenant_id`、`studio_id` 和角色权限约束。
- 用户被移除、离开 Workspace、邀请撤销/过期或 Tenant 停用后，当前上下文必须失效或被重新选择；不能继续沿用旧 Cookie 获得访问。
- 不允许：注册时无条件创建空 Workspace；通过 `ORDER BY created_at LIMIT 1` 等方式选取成员；在客户端自行指定角色；把一个 Workspace 的角色沿用到另一个 Workspace。

### ADR-008 — `/tablet` 根布局最小改动授权

- 状态：**ACCEPTED / LIMITED-SCOPE**
- 决策：批准在独立开发分支中对 `src/app/layout.tsx` 做最小修改，仅将 `/tablet` 路由纳入 `bareShell`（或项目实际等价的独立壳路由判断），使 iPad 页面不被现有 `AppShell` 包裹。
- 修改范围：只允许新增 `/tablet` 路由匹配判断及必要的最小测试；不得重构根布局，不得改变其他路由的包裹行为、Web 导航、断点、Design System、登录流程或现有页面布局。
- PWA：本授权不等于批准全站 PWA。manifest、Service Worker、缓存策略必须限定在 `/tablet` 路径范围；若需改动全站配置或根布局以外的共享行为，先提交差异说明并另行批准。
- 分支要求：仅限隔离分支，不得直接提交 main；先输出改动前后路由行为矩阵及测试，再实施最小变更。
- 验收：`/tablet` 不渲染 `AppShell`；现有 Web、登录、欢迎、邀请、auth 路由行为与基线一致；无意外全站缓存或 Service Worker 控制；回归测试通过。
- 权限边界：本决策只授权上述根布局最小改动，不代表批准完整 P1 UI 开发、数据库迁移、API 写接口、生产部署或合并 main。

## A3. 与原 SaaS ADR 清单的合并规则

原 `ARCHITECTURE-DECISIONS.md` 中 P-01、P-02、P-03、P-04、P-29 分别由 ADR-001 至 ADR-004、ADR-006 裁决。原 P-10 的 Staging 优先原则由 ADR-005 确认。多 Workspace 规则由 ADR-007 裁决；`/tablet` 根布局最小改动范围由 ADR-008 裁决。

以下事项仍为 **PENDING**，不可由 Bot 自行推定：

| 原编号 | 待裁决事项 | 暂行要求 |
|---|---|---|
| P-05 | 注册触发器是否改为只建 profile，租户由显式创建流程建立 | 业务规则已由 ADR-007 裁决：普通注册不自动建空 Workspace，接受邀请只加入目标 Workspace；具体触发器/事务实现仍须先在 Staging 验证 |
| P-06 | 17 张子表是否也增加 tenant_id | 沿用原建议作为设计候选；先输出逐表清单和外键依赖，不直接定案 |
| P-07 | 多门店库存/location_id 范围 | 暂按原文候选 B 设计验证，不改变余额模型 |
| P-08 | 主键类型 | 原建议保持 text；如无冲突可作为实施建议，但须写入实施 ADR |
| P-09 | 迁移历史对齐方式 | 采用只改仓库 migration 文件的候选方案；严禁 `migration repair`、直接写 `schema_migrations` 或 `db push`，直至另行批准 |
| P-10 | H1 具体生产执行 | 仅 Staging 已授权；生产逐项审批 |
| P-11/P-12 | 角色模型及成本/配方可见范围 | 暂不改变既有业务可见性；先输出权限差异矩阵 |
| P-13/P-14 | 平台管理员数据库角色、break-glass | 只做设计与 PoC，不创建生产角色或开放生产访问 |
| P-15 | Auth 注册、邮箱验证、泄露密码保护 | Staging 验证；生产 Auth 配置另行审批 |
| P-16/P-17 | 快照桥接退场与 RPC 语义差异 | 先逐接口差异审计和 staging 验证；不得改变现有库存、烘焙、配方业务规则 |
| P-18/P-19 | 幂等保留期、操作人审计 | 30 天和 actor 字段可作为候选；提交具体迁移设计供审阅 |
| P-20/P-21 | 小程序网关数据库身份、客户账号模型 | 沿用专用网关角色与 customer_accounts 候选，先 PoC 与威胁建模 |
| P-22 | 小程序运营后台入口 | 不改现有 Web 导航；提出独立新增路由方案并单独审批 |
| P-23~P-25 | 自定义域名、白标范围、小程序白标 | 暂不承诺实施；按阶段评估 |
| P-26~P-28 | 租户生命周期、权益执行点、AI 计量 | 先设计；不启用收费或限额逻辑 |
| P-30 | 数据驻留与个人信息合规 | 上线/对外销售前完成专项合规评估 |

原 P0 统一提交中的 D-01~D-60、K-01~K-16、R-01~R-42 继续沿用原编号。本文不重写或自动裁决这些业务规则。若新方案与既有 Web、库存、烘焙曲线、配方计算或交易语义冲突，先提交差异报告。

## A4. 当前事实基线（不得误写成已完成 SaaS）

依据 2026-11-24 只读实查：

- GitHub main：`b5e2ad1`；本地副本 `af28bd4`，审计记录称两者 tree hash 一致。
- Supabase 项目：`ehtorkecueqatwympgsy`。
- public 基表 54（49 张业务表 + 身份/工作室/幂等表）；public 视图 1。
- 业务表 48 张为 0 行；`locations` 1 行（默认库位 MAIN）。身份数据：`auth.users` 1、`profiles` 1、`studios` 1、`studio_members` 1；邀请、审计、幂等表均为 0 行。
- 49 张业务表均有可空 `studio_id`；0 条复合外键；23 张表的业务唯一约束以 `owner_id` 开头。
- `schema_migrations` 实查 17 条；仓库 migration 文件 12 个。历史未对齐。
- Supabase Free，无 PITR；无独立 staging 项目。Storage buckets/objects/policies 均为 0。
- 审计副本运行 Vitest 62 files / 233 tests 通过，`tsc --noEmit` 退出码 0。此结果不是 staging、生产或真实设备验收。

以上均为 2026-11-24 审计时点，不代表当前实时状态；执行前必须重新核对。

---

# Part B — 下一阶段 Staging 执行任务书

## B1. 授权边界

### 已授权

1. 创建独立 Staging Supabase 项目（或使用用户明确指定的独立非生产项目）。
2. 在 Staging 内执行 schema/数据快照、迁移历史比对、测试数据构造、H1 安全修复演练、RLS/RPC/回滚验证。
3. 在隔离分支提交文档、迁移草案、测试代码和 Staging 专用变更；不得自动合并 main。
4. 对 Staging 项目执行可恢复的数据库变更，但每个迁移批次仍需先备份并记录执行日志。

### 未授权

- 生产 Supabase 的任何写入、迁移、策略/函数/授权/Auth 配置修改。
- 生产 `db push`、`migration repair`、写 `schema_migrations`。
- 生产部署、main 合并、生产密钥轮换。
- 删除/重命名生产表、列、约束或业务数据。
- 导入未脱敏的生产个人信息或客户数据到 Staging。
- 改变现有业务规则、库存算法、烘焙曲线算法、配方计算或 Web 现有 UI/流程。
- 购买或升级 Supabase 套餐；PITR 付费升级须单独确认。

## B2. 角色分工

| 角色 | 职责 | 允许修改 | 不允许 |
|---|---|---|---|
| Bot 0 — 总协调 | 维护本 ADR、依赖图、冲突清单、汇总报告 | 文档、任务编排 | 直接改生产或代替用户裁决 PENDING 项 |
| Bot 1 — DB / 多租户 | schema diff、tenant/workspace 迁移草案、复合外键、RLS 设计 | Staging migration、测试、文档 | 生产迁移；未经裁决改变待定模型 |
| Bot 2 — 后端 / 交易 | tenant resolver、RPC、幂等、快照桥接差异 | 隔离分支代码、Staging API/RPC | 改业务语义；提前撤销生产库存写权限 |
| Bot 3 — 多端 / API | iPad、小程序 API 契约与租户上下文设计 | 文档、隔离分支 PoC | 直接接入生产；绕过服务端授权；改现有 Web 页面 |
| Bot 4 — QA / 安全 | 基线、对抗测试、回滚演练、证据归档 | 测试代码、Staging 测试 | 仅凭静态分析宣布安全通过 |

同一文件必须指定唯一主维护 Bot。跨 Bot 修改先由 Bot 0 分配，避免并行覆盖。

## B3. 阶段 0：Staging 建立与基线复核（M0）

### 任务 0.1 — 创建独立 Staging

- 创建新的 Supabase 项目，明确命名 `threebro-coffee-staging`（若名称不可用，使用同等清晰命名）。
- 确认项目 ref、区域、数据库版本、Auth URL、Storage URL、计划套餐与备份能力。
- 生产与 Staging 的 URL、密钥、环境变量分离；Staging 密钥只放在 Staging secret store，不写入仓库、文档或聊天明文。
- Vercel/部署环境新增 staging 环境变量时不得覆盖 production。
- 不把生产 `service_role` key 复制到本地、Staging 或客户端。

### 任务 0.2 — 建立可恢复基线

- 对生产只读导出 schema、migration 文件清单、表/列/约束/索引、RLS policies、函数定义、触发器、grants、视图定义、Auth 配置摘要及 Storage 元数据；不导出明文个人信息。
- 对 Staging 建立初始备份与恢复步骤。
- 使用合成测试用户和合成业务数据；至少建立 Tenant A、Tenant B、各自 Workspace、owner/manager/roaster/viewer/staff 测试成员。
- 记录备份文件 SHA-256、生成时间、工具版本、恢复命令和恢复结果。
- 在 Staging 做一次从备份恢复到空项目的演练，不能只确认备份文件存在。

### 任务 0.3 — 重新核对基线

- 重新读取 GitHub main commit/tree hash，并确认与待执行分支基线一致。
- 重新只读检查生产 schema_migrations 实际条数与仓库 migration 文件列表。
- 复核 49 张业务表、`studio_id` nullable 情况、owner_id 唯一键、复合外键数量、RLS 状态、函数权限、Storage 状态。
- 记录与 2026-11-24 基线的差异；如生产结构已变化，暂停并更新迁移方案。

### 任务 0.4 — Migration history 对齐方案

- 对比线上 17 条 `schema_migrations` 与仓库 12 个 migration 文件的版本号、名称、SQL 内容和执行顺序。
- 生成逐条映射表：线上版本 → 仓库文件 → 差异 → 建议处理。
- 只在隔离分支提出仓库 migration 文件拆分/重排方案；不得直接改数据库 `schema_migrations`。
- 不运行 `supabase db push`，直到映射经审查、Staging 完整验证且另行获准。

**M0 验收：** Staging 可登录；环境变量隔离；基线可复核；备份恢复演练成功；迁移历史差异清单完整；无生产写入证据。

## B4. 阶段 1：H1 安全热修复 Staging 演练

只针对审计中已确认的问题做最小修复，不顺手重构。

| 编号 | 问题 | Staging 修复目标 | 必测用例 |
|---|---|---|---|
| S1 | 任意登录用户可自插任意 studio owner | 移除自插 owner 分支；成员创建仅经受控 RPC/授权管理流程 | A 用户不能给自己插入 B Workspace 的 owner 成员记录；合法邀请可加入 |
| S2 | 受邀人可篡改邀请 | 受邀人无权 UPDATE 邀请；管理操作受限且不可改 token/email/tenant 绑定 | 受邀人不能延长过期、清撤销、改 Workspace/Tenant、换邮箱 |
| S4 | anon 可 EXECUTE SECURITY DEFINER 函数 | 对不应公开的函数撤销 anon/public EXECUTE；新函数默认 deny | anon 调用全部失败；合法 authenticated 路径仍可用 |
| S6 | manager 可降级 owner / 接受邀请覆盖角色 | 成员角色变更受控；接受邀请不得覆盖既有更高权限 | manager 不能授予/撤销 owner；重复接受邀请不能降权 |
| S7 | 幂等表存在 anon 表级 SELECT | 撤销 anon 表级读取 | anon SELECT 失败；授权业务调用不受影响 |
| S13 | 用户邮箱为空时邀请邮箱校验跳过 | 邀请要求邮箱匹配；邮箱为空则拒绝 | 空邮箱拒绝；不匹配拒绝；匹配邮箱成功 |
| S12 | 泄露密码保护未开启 | 仅在 Staging Auth 配置中开启并验证 | 测试弱/泄露密码策略；记录 Auth 配置证据 |

注意：S12 是 Auth 配置变更，不一定通过 SQL migration 完成。必须记录 Staging 控制台配置前后状态。

### H1 测试要求

- 每项漏洞建立修复前/修复后测试证据；修复前可用安全的测试夹具或模拟，不得在生产复现攻击。
- 验证合法 owner、manager、roaster、viewer、staff 路径没有非预期回归。
- 运行 Vitest、TypeScript、现有 Web 核心流程回归。
- 运行 Supabase Security Advisor；记录所有 SECURITY DEFINER 函数的 schema、owner、search_path、EXECUTE grants。目标为无 anon 不必要执行权限；任何例外须逐项说明。
- 每个 H1 migration 配套 rollback SQL；执行“迁移 → 回滚 → 再迁移”至少一次。

**H1 验收：** S1/S2/S6/S13 对抗测试通过；anon 不可执行受限函数/读取幂等表；Staging Auth 配置有证据；回滚演练成功；Web 回归通过。

## B5. 阶段 2：多租户结构 Staging PoC（不进入生产）

### M1 — 控制面 schema 草案

在 Staging 建立候选结构：`tenants`、`tenant_domains`、`tenant_branding`、`plans`、`subscriptions`、`entitlements`、`tenant_usage`、`support_grants`、`platform_admins`、`platform_audit_logs`。

- 明确每张表主键、唯一约束、外键、RLS、可访问角色。
- 控制面与租户业务表分离；不得给平台角色默认业务表读取权限。
- 不接入真实订阅扣费；不启用套餐限额。

### M2 — Tenant / Workspace 映射

- 新建合成 Tenant A，并将现有 Staging studio 映射为 Workspace A。
- `studios.tenant_id` 先 nullable，回填后验证，再按 ADR-001 的阶段性约束设 NOT NULL；不得添加与“一个 Tenant 多 Workspace”未来能力冲突的唯一约束。Tenant 与 Workspace 主键保持独立。
- 当前首期产品是否限制每个 Tenant 只能有一个 Workspace，属于产品阶段限制，不得通过数据库模型把一对多永久锁死。
- 验证 Workspace 删除不能级联删除 Tenant 或业务账本。
- 按 ADR-001 的首期一对一映射，建立 Tenant A / Workspace A 与 Tenant B / Workspace B；让同一个测试用户分别加入两个 Workspace，并设置不同角色，验证跨 Tenant / Workspace 切换和授权边界。

### M3 — active tenant / Workspace resolver PoC

- 实现服务端 `active_tenant_id` 与当前 Workspace 上下文的 httpOnly Cookie 设置/清除流程；若实现选择只存 `active_studio_id`，必须在服务端从 Workspace 解析 Tenant，且 ADR-004 的授权语义保持不变。
- 每个请求校验 Auth session、当前 Workspace 成员关系、Workspace 所属 Tenant、tenant status 与角色权限。
- 一个用户可以属于多个 Workspace；切换 Workspace 必须由服务端验证成员关系后更新 Cookie。
- 测试 Cookie 被篡改、租户/Workspace 成员被移除、Tenant 被停用、用户属于多个 Tenant / 多个 Workspace、不同 Workspace 拥有不同角色等情况。
- 不允许通过最早成员记录、默认老板角色或客户端提交的 studio_id/tenant_id 直接确定授权上下文。
- Cookie 建议使用 Secure、HttpOnly、SameSite 合理配置；路径和过期策略记录在实现文档。
- 不在客户端 localStorage 中存放可被当作授权凭证的 tenant id。

### M3.1 — 多 Workspace 成员与邀请 PoC

- 修复候选方案必须消除注册自动创建空 Workspace 的行为；创建 Workspace 必须来自显式、受授权的创建流程。
- 用户接受邀请时只加入邀请绑定的 Workspace，不得创建额外 Workspace。
- 同一 Auth 用户加入 Workspace A1、A2；为其分别设置 roaster、viewer 等不同角色，验证切换后角色和数据范围正确。
- 无 Workspace 的新用户、已有 Workspace 的受邀用户、邀请邮箱不匹配、过期邀请、撤销邀请、重复接受邀请、已移除成员重新访问等场景均须测试。
- 成员 PATCH 影响 0 行时必须返回明确失败；邀请接受接口必须返回实际成员角色及 Workspace/Tenant 上下文。
- AppShell 和 `/tablet` 必须 fail-closed：成员状态加载失败、无有效 Workspace 或角色未知时，不得按老板身份渲染或暴露写入口。
- 输出多 Workspace 测试矩阵与 API 响应契约；不得仅凭 UI 下拉切换宣称安全。

### M4 — 业务表 tenant_id PoC

- 先选取 3 张代表性表：一张主表、一张子表、一张库存/流水表；不要一次改 49 张。
- 新增 nullable `tenant_id`，按 studio_id → studios.tenant_id 回填。
- 校验 `tenant_id IS NULL` 为 0、行数不变、tenant/studio 映射正确。
- 验证后增加 NOT NULL、`UNIQUE(tenant_id, id)`。
- 产出剩余业务表逐表迁移清单和依赖图。

### M5 — owner_id 唯一键 PoC

- 对代表性表建立 `UNIQUE(tenant_id, business_key)`。
- 先确认应用查询/插入逻辑已切换，再移除对应旧 owner_id 唯一键；本轮仅 Staging。
- 保留 owner_id 字段及本地 SQLite 兼容逻辑。
- 构造同一用户属于 Tenant A/B 且两边使用相同业务 code 的测试，必须允许各租户独立使用。

### M6 — 复合外键 PoC

- 选取至少一组父子关系，例如 Tenant A 的订单引用 Tenant B 的客户。
- 以 `(tenant_id, parent_id)` 引用父表 `(tenant_id, id)`。
- A 订单引用 B 客户必须由数据库拒绝；A 引用 A 客户成功。
- 逐条输出其余 77 条业务外键的映射，不可仅凭自动脚本生成后不检查。

### M7 — RLS PoC

- 新建 `private.is_tenant_member()`、`private.has_permission()` 候选函数；函数设置固定安全 `search_path`，最小授权。
- 仅对 PoC 表启用目标策略，验证 SELECT/INSERT/UPDATE/DELETE 与角色矩阵。
- 验证 tenant_id 不可被客户端 UPDATE；NULL tenant_id 不可写入。
- 验证视图保持 `security_invoker=true`。
- 不在 PoC 中一次替换全部 54 张表策略。

**Phase 1 PoC 验收：** A/B 跨租户隔离测试全通过；同一用户多租户切换不混数据；复合外键阻止跨租户引用；RLS 角色矩阵通过；现有 Web 不受影响；所有迁移均可回滚。

## B6. 阶段 3：交易核心风险验证（Staging）

1. 梳理 `withStudioDb` / cloud-bridge 的所有调用点，标注 GET/POST/PUT/DELETE 和实际副作用。
2. 修复 GET 请求触发整库回写的问题，先在测试分支验证 GET `/api/orders`、`GET /api/recipes` 不产生写入。
3. 对库存余额、流水、预留、幂等表建立快照桥接排除方案；先做双读/对账，不直接撤销 authenticated 写权限。
4. 逐个比较现有服务函数与 `r82_*` RPC 的业务语义，重点核查 roast issue、finish roast、finished reserve、shipment、sales return、packaging posting。
5. 每个语义差异输出：现状行为、RPC 行为、数据影响、是否改变业务规则、建议修复；涉及规则改变必须另行审批。
6. 幂等测试：相同 key 并发 10 次只生效一次；相同 key 不同 request hash 返回冲突；失败事务无残留；不同 Tenant 的 key 不冲突。
7. 库存一致性测试：余额等于有效流水聚合；并发扣减不会超卖；失败时单据、余额、流水一起回滚。
8. 只有当 Staging 证明库存写入已不依赖快照回写时，才演练撤销余额表直接写权限（S3）。

**注意：** 不得为了通过测试而修改库存损耗规则、烘焙曲线算法、配方计算或订单业务语义。

## B7. 阶段 4：多端接口准备（先契约后 UI）

### `/tablet` 根布局授权执行任务

ADR-008 已批准独立分支中的最小根布局修改，但该授权不代表完整 P1 开工许可。

允许的唯一共享文件改动：`src/app/layout.tsx` 中将 `/tablet` 加入 `bareShell` 路由判断（以当前代码真实实现为准）。

执行前：
- 记录该文件当前内容和 Git diff 基线。
- 生成路由行为矩阵，覆盖 `/tablet`、现有 Web 工作台、`/login`、`/welcome`、`/invite`、`/auth`。
- 确认路由匹配不会误伤 `/tabletsomething` 等非目标路径；使用精确路径或安全的子路径匹配。

执行后：
- 验证 `/tablet` 不被 `AppShell` 包裹。
- 验证所有非 `/tablet` 路由行为与基线一致。
- 运行对应布局测试、TypeScript 和现有 Web 回归。
- 提供仅涉及该文件的 diff；若出现额外改动，先撤回并请求批准。

本授权不包括全站 manifest / Service Worker、全局缓存策略、现有导航改动或其他共享布局重构。PWA 配置必须隔离在 `/tablet`，其具体实现另行审阅。

### iPad

- 独立 `/tablet` 路由 + PWA；与 Web 共用业务 API 和权限，不复制业务逻辑。
- 第一阶段先做只读工作台、库存查询、批次查询 PoC；写操作必须使用已通过幂等/交易验证的 API/RPC。
- 烘焙曲线真实采集能力须按设备与浏览器兼容性单独验证；无实时数据时只能展示历史曲线/手动事件，不得伪造实时曲线。
- 采用用户确认的混合 UI：专业数据面板 + 简洁触控操作。

### 微信小程序

- 单一小程序，根据用户身份/权限动态展示消费者、零售、批发入口。
- 消费者/B2B 客户身份与 `tenant_memberships` 员工成员身份分离；不得让消费者身份进入成员 RLS。
- 小程序只访问服务端受控 API，不直连 Supabase 数据库。
- 身份解析、租户绑定、客户价格、订单状态均由服务端校验。
- 暂不接微信支付、退款、积分和对账；小程序白标另行评估。
- 先交 API contract、权限矩阵和页面状态图，再实现 UI。

## B8. iPad P1 的准入条件与边界

P1 正式开发准入条件：
1. M0 Staging 验收通过。
2. H1 成员/邀请缺陷在 Staging 修复并通过多 Workspace 测试。
3. M3 / M3.1 当前 Workspace resolver 与多 Workspace 成员模型 PoC 通过。
4. 曲线快照读取/写入路径完成并发覆盖风险评估；只读轮询不得触发任何写入。
5. `/tablet` 根布局最小改动通过路由回归。

P1 第一阶段限定为在线只读焙烘师跟随壳：工作台、进行中批次、曲线/事件只读展示、生豆/熟豆库存查询。iPad 不直接连接烘豆机，不下发机台命令，不写烘焙事件，不执行库存变更，不承诺离线或亚秒级实时。

轮询必须展示最后更新时间、最后成功获取时间和连接状态；轮询频率须通过 Staging 双设备测试确定。若云端快照机制可能发生并发覆盖，暂停跟随功能实现，先提交数据路径修复方案。

## B9. 统一质量门槛

每个阶段必须交付以下证据：

- 代码 commit SHA / branch 名称。
- migration 文件与 rollback 文件。
- 执行环境和项目 ref（不得包含密钥）。
- 迁移前后 schema diff。
- 关键表行数、NULL 检查、约束检查。
- RLS 对抗测试结果（Tenant A/B、各角色）。
- Vitest、`tsc --noEmit`、Web 回归结果。
- Security Advisor 输出及例外说明。
- 回滚演练日志。
- 未解决问题、风险和需用户裁决事项。

任何一项红灯：停止下一阶段，不允许 Bot 自动绕过。

## B10. 停止条件（Stop-Ship）

出现以下任一情况，立即暂停：

1. Staging 项目 ref 或环境身份无法确认。
2. 发现生产连接串/密钥被用于 Staging 测试。
3. 迁移历史无法解释或 schema 与基线不一致。
4. 回滚脚本缺失或恢复演练失败。
5. RLS 允许 Tenant A 读取/修改 Tenant B 数据。
6. 子表可通过外键引用其他 Tenant 的父表记录。
7. Web 既有关键流程回归失败。
8. 库存余额与流水不一致或重复请求产生重复交易。
9. RPC 与现有服务逻辑出现未批准的业务语义变化。
10. 任务需要生产写入、付费升级、真实数据导入或部署，但没有新的明确授权。

---

# Part C — 给 Grok Bot 0 的总执行指令

你是 Three Brothers Coffee OS 的总协调 Bot 0。请把本文件作为本阶段唯一执行边界，并把用户已批准的 ADR-001 至 ADR-008 写回项目文档的唯一 ADR 清单。保留原 P0 编号 D-01~D-60、K-01~K-16、R-01~R-42，不要重编号。

## 你的第一批任务

1. 检查仓库当前分支和 commit，确认不在 main 上直接实施。
2. 创建隔离工作分支，建议 `staging/saas-m0-h1`。
3. 先完成 M0 文档与环境准备；创建 Staging 项目必须使用独立凭据和独立环境变量。
4. 将 Bot 1/2/3/4 分配到本任务书对应范围；每个文件只设一个主维护 Bot。
5. 先提交 M0 验收报告，再开始 H1 Staging 演练。
6. H1 完成后提交漏洞修复证据、对抗测试、Security Advisor 和回滚演练报告。
7. 然后才开始多租户结构 PoC；不允许直接把 49 张表一次性迁移。

## 必须遵守

- 不连接或写入生产 Supabase；若发现当前环境默认指向生产，立即停止。
- 不运行生产 `db push`、`migration repair`，不修改生产 `schema_migrations`。
- 不合并 main、不部署生产、不删除数据。
- 不把 PENDING 决策写成 ACCEPTED。
- 不改现有 Web UI/导航/流程，不改变库存、烘焙、配方和交易规则。
- 不把 service_role key 放进浏览器、小程序、iPad 客户端或日志。
- 不使用未经脱敏的真实客户数据。
- 不声称完成了未实际运行的测试；所有结论标注“已运行 / 静态审查 / 设计建议 / 待外部设备验证”。
- 每次执行前确认目标项目 ref；每次数据库写操作前再次确认当前项目为 Staging。
- 若任何任务超出授权范围，停止并向用户列出需要批准的具体动作。

## 交付目录建议

```text
docs/saas/
  ARCHITECTURE-DECISIONS.md          # 唯一 ADR 清单，写入 ADR-001~008
  STAGING-EXECUTION-PLAN.md          # 本任务书
  STAGING-BASELINE-REPORT.md
  STAGING-MIGRATION-HISTORY-MAP.md
  STAGING-H1-SECURITY-REPORT.md
  STAGING-ROLLBACK-REPORT.md
  STAGING-MULTITENANT-POC-REPORT.md
  PENDING-DECISIONS.md

evidence/staging/
  environment-check.md
  schema-before/
  schema-after/
  policy-snapshots/
  function-grants/
  test-logs/
  rollback-logs/
```

**最终交付不是“代码已写”，而是一个可复核、可回滚、隔离生产的 Staging 结果包。只有用户审阅并另行批准后，才可讨论生产迁移。**


---

# Part D — 本次用户最终裁决（2026-11-26）

以下两项由用户明确批准，优先于此前报告中的“待拍板”状态：

1. **多 Workspace：ACCEPTED。** 一个账号允许加入多个工作室；各 Workspace 的角色独立；普通注册不自动创建空 Workspace；接受邀请只加入邀请指定的 Workspace。详见 ADR-007。
2. **根布局最小改动：ACCEPTED / LIMITED-SCOPE。** 批准在独立分支中仅修改 `src/app/layout.tsx`，将 `/tablet` 加入 `bareShell`；不得重构根布局或改变其他路由行为。详见 ADR-008。

这两项批准不改变 M0 当前 BLOCKED 的状态，不代表 H1 已修复，不代表生产操作授权，也不代表完整 iPad P1 已获准开工。Bot 必须先按 B8 的准入条件完成 Staging 验收。

---

# Part E — 产品交付路线最终裁决与在执行任务调整（V1.2，2026-11-26）

本部分是用户在 V1.1 后作出的最新产品路线决定。与 iPad / 多端交付有关的旧描述如与本部分冲突，以本部分为准；其他 ADR、M0/H1 准入条件、Staging-only 和生产审批边界继续有效。

## E1. 用户最终产品目标

- **产品形态：Web SaaS + iPad 专用工作端。**
- **Web：** 作为完整 SaaS 管理工作台，继续承载完整业务能力。
- **iPad：** 采用独立 `/tablet` 路由，以 PWA 方式通过 Safari 添加到主屏幕使用。
- **分发方式：** 当前阶段采用 PWA，不以 App Store 原生应用上架为交付目标。
- **架构原则：** 一套核心业务逻辑、一套服务端 API / 权限体系；Web 与 iPad 仅做不同端的体验适配，不复制业务规则，不建设第二套后端。
- **原生 App：** 暂不开发。未来如有明确客户需求，再单独立项评估；不得把 PWA 任务扩展成原生 App 工程。

## E2. 现有 Web 工作台保护规则

1. 现有 Web 页面、导航、断点、业务流程和 Design System 均保持不变。
2. 不得为了适配 iPad 而重构现有 Web AppShell 或全局布局。
3. `/tablet` 必须使用独立页面壳；ADR-008 仅授权在独立分支中对 `src/app/layout.tsx` 做最小改动，将 `/tablet` 纳入 `bareShell`。
4. 任何超出上述范围的共享组件、全局 CSS、导航或根布局变更，必须先提交 diff 和影响分析，另行取得批准。

## E3. PWA 实施范围与安全限制

PWA 只作用于 `/tablet`，不得意外控制或缓存整个 Web SaaS。

允许进入设计/隔离分支实现的 PWA 项目（仍受 B8 准入条件约束）：

- `/tablet` 专用 Web App Manifest；设置合理的名称、短名称、图标、主题色、启动显示模式和 `start_url` / `scope`。
- `/tablet` 专用 Service Worker 注册与生命周期管理。
- 仅缓存必要的静态应用资源；不得缓存 Supabase 管理接口、认证响应、用户私有业务 API、租户数据或带有身份信息的响应，除非另有经过安全审查并获批准的缓存设计。
- 明确版本更新提示、Service Worker 更新与回滚策略。
- 网络状态、最后成功同步时间、数据更新时间、请求失败状态的可见提示。
- 安装指引：iPad Safari → 分享 → 添加到主屏幕。不得声称所有浏览器/系统均提供相同安装体验。

当前不批准：
- 离线写入、离线交易队列、自动冲突合并。
- 将私有业务数据长期持久化到 Cache Storage / IndexedDB。
- 全站 Service Worker、全站离线缓存或改变 Web 首页安装行为。
- 将“可安装 PWA”宣传为“完全离线可用”。
- App Store 提交、原生 iOS/iPadOS 工程、Apple Developer 付费账号支出。

## E4. iPad 工作端第一版产品边界

第一版定位为**在线只读现场工作端**，目标是帮助烘焙师在 iPad 上查看电脑端正在记录并同步到云端的数据。

允许的首期页面范围（进入 P1 后实施）：

1. `/tablet` 工作端首页：当前 Workspace、用户身份/角色、连接状态、最后同步时间。
2. 进行中烘焙批次列表与批次详情。
3. 烘焙曲线、BT / ET（仅当云端已有可信数据时）、事件时间线只读展示。
4. 生豆/熟豆库存只读查询。
5. 最近批次与历史记录只读查询。
6. 加载、空状态、权限不足、网络断开、数据过期、服务端错误等完整状态。

首期明确不做：

- iPad 直接连接烘豆机或承担 Web Serial 温度采集。
- iPad 向烘豆机下发控制命令。
- iPad 写入烘焙事件、批次状态或库存变更。
- 门店 POS、零售收银、店员排班、吧台调拨、微信小程序。
- 未经验证的“实时曲线”宣传；轮询只能称为定时刷新/近实时展示，并显示更新时间。
- 离线业务操作与离线写入队列。

数据链路必须保持清晰：
**烘豆机 → 电脑端 Chrome/Edge Web Serial 采集 → 现有业务逻辑写入云端 → iPad `/tablet` 通过受控只读 API 查看。**

iPad 显示 BT / ET、曲线或事件前，必须确认数据已成功写入云端且查询接口返回的是当前批次数据。不得从本地电脑 DOM、局域网或客户端临时状态伪造云端实时数据。

## E5. 对当前 Grok 在执行工作的即时指令

用户说明 Grok 已经在执行项目任务。因此不得让 Bot 重新开一轮重复审计、重复创建分支或覆盖正在进行的工作。Bot 0 必须先做**执行状态对齐**：

1. 立即检查当前 Grok 各 Bot 的任务、分支、工作区、未提交 diff、已提交 commit、正在运行的测试和当前目标环境。
2. 列出已完成、进行中、未开始、阻塞四类事项，并附 branch / commit / 文件路径。
3. 对照 V1.2 逐项标注是否符合最新产品路线：Web SaaS + `/tablet` PWA。
4. 保留符合授权且已有证据的工作；不得因版本升级而丢弃或覆盖有效改动。
5. 若现有工作正在修改 `/tablet`，检查是否严格遵守 ADR-008 与 E2；若超范围，先暂停相关改动并给出最小修正建议，不得擅自扩大授权。
6. 若已有 PWA 相关改动，检查是否限定 `/tablet` scope，是否缓存私有 API/认证/租户数据；不符合 E3 的部分必须暂停并报告。
7. 不创建重复分支；如当前分支不安全或直接基于 main 工作，先报告状态和风险，再由 Bot 0 提出隔离方案。不得擅自重置、删除分支或丢弃未提交工作。
8. 将本 Part E 合并进项目唯一任务书，并同步更新 `docs/saas/ARCHITECTURE-DECISIONS.md`、`docs/saas/STAGING-EXECUTION-PLAN.md`、`docs/saas/PENDING-DECISIONS.md`（若这些文件存在；若路径不同，先定位实际唯一文件，不得另造重复版本）。
9. 当前已在执行的 M0 / H1 / 多 Workspace 工作继续按原顺序推进；M0 未通过前，不得开始完整 iPad P1 实现。
10. ADR-008 的 `/tablet` bareShell 最小改动可按已批准范围在隔离分支实施，但不得以此作为 P1 准入通过的替代证据。

## E6. 更新后的阶段顺序与准入

| 阶段 | 工作内容 | 准入 / 状态 |
|---|---|---|
| M0 | Staging、环境隔离、备份恢复、基线与 migration history 核实 | 当前首要阻塞；未通过不得进入 H1 完整演练之外的后续实施 |
| H1 | 成员/邀请安全修复与对抗测试 | 仅 Staging；按原任务书 |
| M3 / M3.1 | 多 Tenant / Workspace resolver、同账号多 Workspace、邀请与角色隔离 | 必须通过测试 |
| ADR-008 | `/tablet` bareShell 最小改动 | 已授权，可在独立分支单独完成 |
| P1-A | iPad 在线只读工作端 | 仅在 B8 全部准入条件满足后开始 |
| P1-B | `/tablet` 专用 PWA 安装与静态资源缓存 | P1-A 基础体验稳定后；安全审查通过 |
| 商业化 | 客户试用、SaaS 订阅、正式客户数据 | 需另行制定上线验收与生产审批 |

注意：原 B8 准入条件继续有效。PWA 规划或 manifest / Service Worker PoC 不构成 M0、H1 或 M3 验收通过。

## E7. P1 验收标准补充

### iPad 功能验收
- iPad Safari 可打开 `/tablet`；添加到主屏幕后启动到 `/tablet`，而不是 Web 首页。
- `/tablet` 不渲染现有 Web AppShell。
- 现有 Web 路由行为与改动前一致。
- 多 Workspace 用户只看到当前有效 Workspace 授权范围内的数据；切换 Workspace 后服务端重新验证成员关系。
- 烘焙师只读角色无写入口；直接调用写 API 也必须被服务端拒绝。
- 曲线/批次/库存数据均来自受控服务端接口。
- 显示最后数据更新时间、最后成功请求时间、连接状态和错误状态。
- 两台设备测试：电脑端记录批次并同步后，iPad 能在约定轮询周期内读取一致数据；记录延迟、请求量、失败恢复和并发覆盖风险。
- 无法取得可信云端数据时，明确显示数据不可用/过期，不显示伪造实时读数。

### PWA 验收
- manifest、图标和 Service Worker scope 限定在 `/tablet`。
- 不拦截或缓存 Web SaaS 其他路由。
- 不缓存认证响应、私有业务 API 响应、租户私有数据或敏感个人信息。
- 注销、切换 Workspace、成员撤销后，不得通过旧缓存显示前一身份的数据。
- Service Worker 更新、版本回退和缓存清理有测试证据。
- 明确提示：当前版本需要网络连接；不支持离线写入。

## E8. 本次明确未授权事项

即使本任务书 V1.2 已更新，以下仍未获批准：

- 生产数据库写入、生产迁移、生产 RLS / Auth 修改。
- 生产部署、GitHub main 合并、正式客户数据导入。
- 付费升级 Supabase / PITR 或购买 Apple Developer 账号。
- App Store 原生应用开发与提交。
- 离线业务写入、库存/订单/烘焙事件写入 iPad。
- POS、微信小程序、白标定制、订阅扣费等超出当前阶段的功能。

## E9. 发给 Grok Bot 0 的即时执行消息

请立即将本任务书更新至 V1.2，并按 Part E 对当前正在执行的工作做状态对齐。

项目负责人最终确认产品路线：
- Web SaaS 是完整管理工作台；
- iPad 采用独立 `/tablet` PWA，通过 Safari 添加到主屏幕；
- 当前不开发 iPad 原生 App，不以 App Store 上架为本阶段目标；
- 一套业务逻辑与 API，Web/iPad 仅做端侧体验适配；
- iPad 第一版是在线只读现场工作端；
- 电脑端负责 Web Serial 温度采集，iPad 读取已同步到云端的数据。

执行要求：
1. 先盘点你和其他 Bot 当前正在做什么：分支、commit、diff、测试、环境、文件。
2. 不重复审计，不重复建分支，不覆盖或丢弃正在进行的有效工作。
3. 对照 V1.2 判断现有工作是否合规；超出授权的改动暂停并报告。
4. M0 / H1 / M3 按原顺序推进；M0 BLOCKED 时不得启动完整 P1。
5. ADR-008 只允许在独立分支最小修改 `src/app/layout.tsx`，仅把 `/tablet` 加入 `bareShell`。
6. PWA 的 manifest / Service Worker 必须限定 `/tablet`，禁止缓存认证、私有 API 和租户数据。
7. 不开发离线写入，不开发原生 App，不做 App Store 提交。
8. 不改现有 Web UI、导航、业务逻辑，不连接或写入生产数据库，不合并 main，不部署生产。
9. 第一份回报请提供：当前执行状态矩阵、分支/commit/diff、M0 状态、与 V1.2 的差异、下一步不超过 5 项任务及阻塞项。

不得仅回复“已更新”。必须给出实际检查证据；未检查的内容明确标记为“未知/待核实”。

