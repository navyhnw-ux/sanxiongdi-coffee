# 架构决策记录（ADR）— 三兄弟咖啡 OS SaaS（唯一 ADR 清单）

> 2026-11-26（UTC+8）更新：按唯一任务书 V1.2 写入用户已批准的 ADR-007、ADR-008（原文照录自 `STAGING-EXECUTION-PLAN.md` Part A），并同步 A3 合并规则与 P-05 暂行要求。**M0 仍为 BLOCKED**；本更新不构成 M0 验收通过，不代表 H1 已修复，也不代表完整 iPad P1 已获准开工。最新产品路线以任务书 Part E 为准。
> 2026-11-24（UTC+8）更新：写入用户已批准的 ADR-001～ADR-006（原文照录自 `STAGING-EXECUTION-PLAN.md` Part A）。
> 原 P-01～P-30 与 P0 统一提交 D-01～D-60、K-01～K-16、R-01～R-42 **保持原编号与原文**，未重编号、未改写。
> 按 A3：P-01、P-02、P-03、P-04、P-29 分别由 ADR-001～ADR-004、ADR-006 裁决；P-10 的 Staging 优先原则由 ADR-005 确认；多 Workspace 规则由 ADR-007 裁决；`/tablet` 根布局最小改动范围由 ADR-008 裁决。P-05 的业务规则已由 ADR-007 裁决，具体触发器/事务实现仍为 **PENDING**（见 `PENDING-DECISIONS.md`）。其余 P 条仍为 **PENDING**。
> 下方第二部分保留原 SaaS 审计 ADR 文档全文；其中被 ADR 裁决的 P 条以本节为准。

# 第一部分 — 已批准 ADR（ADR-001～008）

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

---

# 第二部分 — 原 SaaS 审计 ADR 文档（2026-11-24，原文保留）

# 架构决策记录（ADR）— 三兄弟咖啡 OS SaaS

- 维护人：Bot 0（总协调）。这是**唯一**的架构决策清单，其他 9 份文档引用这里的编号，不另起决策。
- 日期：2026-11-24（北京时间）
- 依据：用户消息 t294u；代码 main `b5e2ad1`（tree `f3e4295`，与本地 `af28bd4` 一致）；线上库 `ehtorkecueqatwympgsy` 只读实查（见 `../../evidence/BASELINE.md`）。
- 状态只有两种：**已定**＝t294u 或此前用户已明确拍板，本轮不再讨论；**待审**＝需要 ChatGPT（产品方向裁决者）批准，附选项与 Bot 0 建议。建议不等于决定。
- 本轮没有执行任何决策。
- P0 统一提交（`/workspace/threebro/p0-ipad-miniprogram/docs/submission/chatgpt-submission.md`）里的产品问题 D-01~D-60、冲突 K-01~K-16、风险 R-01~R-42（`audit/ipad-miniprogram-risk-register.md`）**沿用原编号，不重复提问**。为避免与它们撞号，本文已定项用 `D-01~D-17` 时一律写作 **SD-xx**（SaaS Decided），待审项为 **P-xx**。第四节列出每条 P 与 P0 D 条的对应，以及 SaaS 方向让哪些 D 条失效或改变。

## 一、已定（17 条）

| 编号 | 决策 | 来源 |
|---|---|---|
| SD-01 | 交付模式为云端 SaaS，所有客户账号登录使用，不为单个客户维护独立系统 | t294u |
| SD-02 | 基础版统一品牌「三兄弟咖啡 OS」；高级版支持客户自有品牌（白标） | t294u |
| SD-03 | 技术基础沿用 Next.js + Supabase（Auth / PostgreSQL / RLS / Storage / RPC） | t294u |
| SD-04 | 统一业务核心、多端共用、多租户隔离；先做多租户与交易一致性，再扩终端与商业化 | t294u |
| SD-05 | 终端：Web（老板/管理）、iPad（烘焙/门店）、微信小程序（零售/B2B）、平台管理控制台 | t294u |
| SD-06 | 现有 Web UI 与业务流程不擅自重构；不改库存、烘焙曲线、配方计算规则（改动须先出差异报告并获批） | t294u、此前治理 |
| SD-07 | 模块化单体，不拆微服务 | t294u |
| SD-08 | 数据隔离＝PostgreSQL RLS + 服务端租户校验 + 复合外键；不能只靠 `WHERE tenant_id=` | t294u |
| SD-09 | 关键交易走 PostgreSQL RPC 单事务：租户校验、幂等键、并发控制、失败回滚、完整流水、操作人与时间 | t294u |
| SD-10 | 商业化不再依赖「整库拉入内存 SQLite 再整库回写」的云端桥接 | t294u |
| SD-11 | iPad 为 Next.js 独立 `/tablet` 路由 + PWA | t294u |
| SD-12 | 小程序是独立前端，只经服务端受控业务 API，不直连 Supabase；第一阶段不接微信支付、退款、积分、对账 | t294u、此前治理 |
| SD-13 | Phase 1 Tenant 与 Workspace 一对一，但模型保留两个概念 | t294u |
| SD-14 | 平台运营管理员与租户管理员是两套权限；平台管理员默认看不到配方、成本、供应商、客户名单；紧急支持须授权、限时、审计 | t294u |
| SD-15 | 白标靠租户级品牌/域名/授权配置实现，不维护多套代码分支 | t294u |
| SD-16 | 订阅制；价格现阶段只是待验证假设，不定价 | t294u |
| SD-17 | 用户可加入多个租户（Phase 1 工作项「用户加入多个租户」） | t294u 路线图阶段 1 |

## 二、待审（30 条）

格式：问题 / 选项 / Bot 0 建议 / 影响面。优先级 P0＝阻塞 Phase 1 开工，P1＝阻塞对应阶段，P2＝可后置。

### A. 数据模型（Bot 1）

**P-01（P0）tenant 与现有 studios 的关系**
- 现状（实查）：`studios(id uuid, name, created_by, created_at, updated_at)`，没有状态、套餐、slug、品牌字段；49 张业务表以可空 `studio_id` 指向它；RLS 全部基于 `studio_members`。
- 选项：A 新建 `tenants`，`studios` 降为 Workspace，加 `tenant_id NOT NULL`（1:1）；B 新建 `tenants`，与 `studios` 共用主键（`studios.id = tenants.id`）；C 直接把 `studios` 当 tenant 扩字段。
- 建议：**A**。C 正是 t294u 明确反对的「改名即完成」；B 省一列但把 Tenant 与 Workspace 焊死，将来一租户多工作空间要再拆一次。
- 影响：所有 RLS、RPC、快照桥接、`resolveStudioAccess`。

**P-02（P0）业务表是否新增 `tenant_id`，还是沿用 `studio_id` 当租户键**
- 选项：A 49 张表新增 `tenant_id uuid NOT NULL`，保留 `studio_id` 作 workspace 键；B 只把 `studio_id` 改 NOT NULL，语义上视为 tenant 键，等真有多 workspace 再加 `tenant_id`。
- 建议：**A，且现在做**。线上 49 张业务表里 48 张是 0 行、`locations` 1 行，加列+回填几乎零数据风险；有真实数据后再加，回填和锁表成本都会高很多。
- 影响：复合外键、唯一约束、RLS、所有写入路径。

**P-03（P0）`owner_id` 的去留**
- 现状：32 张主表有 `owner_id NOT NULL`，云端写入时一律写成老板 user_id；23 张表的业务唯一键是 `(owner_id, …)`。同一人拥有两个租户时 `UNIQUE(owner_id, code)` 会互相冲突（例如两个租户都有 `MAIN` 库位——注册触发器已经用 `on conflict (owner_id, code) do nothing` 默默跳过了第二个）。
- 选项：A 唯一键改为 `(tenant_id, …)`，`owner_id` 改可空并标记废弃，本地 SQLite 模式继续用；B 立即删除 `owner_id`。
- 建议：**A**。B 会同时打断本地 SQLite 模式和快照桥接（`pickDataOwnerId`），属于全表大改。
- 影响：23 个唯一约束、`handle_new_user`、本地模式。

**P-04（P0）当前租户如何确定（修 R1 的一半）**
- 现状：5 处查询「我的第一条有效成员记录」，只有 `runtime.ts` 排序（`created_at` 升序）。
- 选项：A 服务端 httpOnly cookie `active_tenant_id`，每请求复核成员关系；B `profiles.current_tenant_id` 列；C URL 前缀 `/t/{slug}/…`。
- 建议：**A + 统一函数 `getActiveMembership()`**；C 会改动全部 Web 路由，违反 SD-06。
- 影响：5 处查询、iPad、顶栏工作室名。

**P-05（P0）注册是否继续自动建工作室（修 R1 的另一半）**
- 现状：`private.handle_new_user` 无条件建 profile + studio + owner 成员 + 默认库位。
- 选项：A 触发器只建 profile，租户由显式「创建工作室」流程（RPC）建立；B 带邀请令牌注册时不建，其余照旧；C 接受邀请时清理空工作室。
- 建议：**A**。SaaS 需要自助开通流程（阶段 4），B/C 都是补丁；小程序消费者如果将来进 auth.users，A 也避免每个消费者变成老板。
- 影响：触发器、`/welcome`（改文案或复用现有页面，不改布局）。

**P-06（P1）17 张子表是否也加 `tenant_id`**
- 选项：A 加（冗余但可做复合外键、RLS 不用联表）；B 不加，靠父表。
- 建议：**A**。现状子表已经冗余 `studio_id`，A 与现状一致；复合外键必须要它。

**P-07（P1）哪些表加 `location_id`**
- 已有：`inventory_balances`、`inventory_movements`、`inventory_document_lines`、`roast_batch_inputs`、`stocktake_lines`、视图。
- 待定：`roasted_lots`、`finished_lots`、`packaging_materials`（都在行上直接存余额，没有库位）。选项：A 现在按地点拆余额（新增 `*_balances` 表）；B 先加可空 `location_id` 只作归属，余额仍单点；C 不加。
- 建议：**B**（与 P0 后端审计 Q-R3「V1 不分」一致，同时给多门店留口子）；`roast_batches`、`roaster_machines`、`shipments`、`stocktakes` 加可空 `location_id`。
- 影响：门店零售、多门店套餐限制。

**P-08（P1）主键类型**
- 现状：业务表 `id` 为 text（应用生成 UUID 字符串），身份表为 uuid。
- 建议：保持 text，不改类型；复合外键用 `(tenant_id uuid, id text)`。改类型是全表重写，收益低。

**P-09（P1）迁移历史对齐**
- 现状：线上 17 条，仓库 12 个文件，名字和拆分不一致。
- 选项：A 按线上历史拆分/改名仓库文件，使 `supabase migration list` 对齐；B 用 `migration repair`（会写 `schema_migrations`）。
- 建议：**A**，不碰 `schema_migrations`；在对齐前禁止任何 `db push`。

### B. 安全与权限（Bot 1 / Bot 4）

**P-10（P0）S1/S2/S4/S6/S7 热修复的时机**
- 建议：作为**独立热修复**先于 Phase 1 其他工作，单独迁移、单独回滚脚本。它们现在就在线上，且只要开放注册就可利用（S1：任何登录用户可把自己插成任意工作室老板）。需要用户/ChatGPT 批准才能执行。

**P-11（P1）角色模型**
- 选项：A 固定系统角色（owner/manager/roaster/viewer + staff），权限点存在 `permissions` / `role_permissions` 表里、平台统一维护；B 租户可自定义角色。
- 建议：**A**，B 留给高级版（P-27 授权项）。不新建员工表，`staff` 作为 `tenant_memberships` 的第 5 个角色（与成员审计一致）。

**P-12（P1）成本与配方头的可见性**
- 现状：`recipes`、`cost_entries`、`production_runs.*cost*`、`finished_lots.unit_cost_per_bag_minor`、`packaging_materials.unit_cost_minor` 对 viewer 可读。
- 选项：A 仅 owner/manager；B owner/manager/roaster；C 保持现状。
- 建议：**A 读成本，B 读配方头**；属于权限规则变化，必须审批。

**P-13（P0）平台管理员身份与数据库访问路径**
- 现状：代码禁止任何 service_role（`src/lib/supabase/env.ts:23-35`），没有平台管理员概念。
- 选项：A 平台控制台独立部署 + 专用数据库角色 `platform_ops`，只授予控制面表和少量 SECURITY DEFINER 函数；B 控制台用 service_role；C 在租户应用里给某些用户加 `is_platform_admin` 标志。
- 建议：**A**。B 会绕过全部 RLS，与 SD-14 冲突；C 把两套权限混在一起。

**P-14（P1）紧急支持（break-glass）规则**
- 建议默认值：租户 owner 在应用内批准；默认只读；最长 24 小时，续期须再次批准；范围按模块勾选（配方/成本/客户名单默认不勾）；每次读写同时写平台审计与租户审计，租户 owner 可见。选项：时限 4h / 24h / 72h；是否允许「租户联系不上时由两名平台管理员双人批准」。
- 建议：24h；双人批准仅限安全事件，且事后通知租户。

**P-15（P1）开放注册与 Auth 设置**
- 待确认：Supabase Auth 是否允许公开注册（本轮无法只读确认）、是否开启泄露密码保护（顾问 WARN）、是否要求邮箱验证。
- 建议：Phase 1 前开启泄露密码保护与邮箱验证；自助注册开放到阶段 4 再开。

### C. 交易核心（Bot 2）

**P-16（P0）快照桥接的退场节奏**
- 选项：A Phase 2 先把库存类表从快照回写中排除、所有库存写改 RPC，其余模块 Phase 3 再迁；B 一次性全部改为直接读写/RPC；C 保留。
- 建议：**A**。同时立即修 `GET /api/orders`、`GET /api/recipes` 误按写处理（会触发整库回写）。

**P-17（P0）RPC 与快照版语义差异的处理**
- 现状：`r82_roast_issue` 不更新投入行与批次状态；`r82_finish_roast_batch` 不查状态；`r82_reserve_finished` 不写预留行；`r82_post_shipment` 不写出库行、不核对订单；退货 RPC 不写退货单与流水；`r82_post_packaging` 不写投入/产出与成本。
- 建议：**RPC 向现有服务函数的语义看齐，不改规则**；逐个出差异报告，凡是需要改规则的单独提审（SD-06）。

**P-18（P1）幂等规则**
- 建议：事务开头「先占位」（`insert … on conflict do nothing returning`）+ `request_hash`；同键不同内容返回 409；空键拒绝；键按租户隔离；保留 30 天（P0 审计 Q-R6）。选项：保留 7 / 30 / 90 天。

**P-19（P1）操作人记录**
- 现状：`audit_logs` 无操作人列，`owner_id` 写的是老板 id，真实操作人无处可查。
- 建议：所有 RPC 与审计行写 `actor_user_id = auth.uid()`（服务端推导，不信 payload）；`operator_name`/`cupper_name` 保留文本并加可空 `*_member_id`。

### D. 多端与白标（Bot 3）

**P-20（P1）小程序网关身份**（即 P0 审计 Q-M1）
- 选项：A 专用数据库角色 + `mp_*` 函数；B 服务端 service_role；C 每个消费者建 auth 用户。
- 建议：**A**。

**P-21（P1）消费者/B2B 客户的身份存放**
- 建议：独立 `customer_accounts`（租户内），不进 `tenant_memberships`，永远不能通过成员 RLS。

**P-22（P1）小程序后台入口（Q-M12，Web 不能改）**
- 选项：A 新增独立后台路由组（不改现有页面）；B iPad 管理模式；C 暂用 SQL。
- 建议：A，挂在现有设置组之外的新路由，不改现有页面与导航结构——但新增导航项本身也算「改 Web」，需要明确批准。

**P-23（P2）自定义域名方案**
- 建议：Vercel 项目多域名 + 中间件按 Host 解析租户 + `tenant_domains` 验证状态；平台域名用 `{slug}.平台域名`。需评估 Vercel 套餐域名数量限制（未核实）。

**P-24（P2）白标可配置范围**
- 建议：只开放有限令牌（名称、Logo、主色、登录页背景、联系方式、是否显示 Powered by），不开放任意 CSS/HTML。

**P-25（P2）小程序白标（每客户独立主体/AppID/审核）**
- 状态：**需单独评估**。本轮不设计实现方案。

### E. 商业化与运营（Bot 0）

**P-26（P1）租户生命周期**
- 建议：试用 → 正常 → 到期宽限（只读，30 天）→ 停用（仅登录与导出）→ 删除（仅书面申请 + 导出 + 30 天冷静期 + 软删除后再物理删除）。到期、停用都不删数据。选项：宽限 14/30/60 天。
- 现状风险：`studios_delete` 策略允许 owner 直接 DELETE 工作室（业务表外键 NO ACTION 会在有数据时拦住，但成员与邀请会级联删除）。

**P-27（P1）授权（entitlements）的执行点**
- 建议：功能开关与数量限制在服务端 API + RPC 检查，不写进 RLS（RLS 只管隔离与角色）；超限只拦新增，不影响已有数据读取。

**P-28（P1）AI 用量计量**
- 现状：全平台一个 `AI_API_KEY`；`ai-usage-guard` 的计数在每次请求里从 0 开始（`src/app/api/suggestions/[batchId]/explain/route.ts:63`），没有持久计量，也无法按租户归属成本。
- 建议：新增 `tenant_usage` 按租户/日记录 AI 调用与成本，平台 key 不下发租户。

**P-29（P0）Supabase 套餐与备份**
- 现状：Free 套餐，无 PITR。
- 建议：Phase 1 迁移前做逻辑备份（schema + data）；第一家真实客户数据进入前升级到含 PITR 的套餐，并建独立 staging 项目。涉及付费，需用户决定。

**P-30（P1）数据驻留与合规**
- 现状：项目区域 ap-southeast-1（新加坡）。面向中国大陆工作室、小程序个人信息（手机号、地址）可能涉及数据出境与备案要求。
- 建议：**需单独评估**（法务/合规），在小程序上线和对外销售前给出结论。本轮不下结论。

## 三、最关键的 10 条待审（供总报告引用）

P-01、P-02、P-03、P-04、P-05、P-10、P-13、P-16、P-17、P-29（即全部 P0 级待审项；与总报告 §6 一致）。

## 四、与 P0 统一提交（D-01~D-60）的对应关系

### 4.1 SaaS 方向**改变或失效**的 D 条

| P0 编号 | 原问题 / 原建议 | SaaS 方向下的变化 | 对应 SaaS 条 |
|---|---|---|---|
| D-05 | 一个账号能否属于多个工作室、「当前工作室」怎么选；原建议 A「V1 每人只用一个工作室」 | **原建议 A 失效**：t294u 阶段 1 明确「用户加入多个租户」（SD-17）。问题变为「租户切换」机制与注册是否自动建租户 | P-04（切换机制）、P-05（注册不建租户） |
| D-01 | 是否在 P1 前修 S1/S2/S3/S4/S6、R1、GET 误回写、快照回写库存表、RPC 缺口 | **范围扩大并拆分**：S1/S2/S4/S6/S7/S12/S13 拆成独立热修复（P-10）；R1 并入多租户底座（P-04/P-05）；S3、快照、RPC 缺口并入交易核心（P-16/P-17）；新增 S8 复合外键、S9 唯一键、S10 操作人 | P-10、P-16、P-17、P-19 |
| D-06 | 店员作为第 5 个角色 vs 独立员工表 | 方向不变（仍建议不另建员工表），但落点从 `studio_members.role` CHECK 改为 `tenant_memberships` + `roles/role_permissions` 预置角色 | P-11 |
| D-11 | 谁能看成本 | 不变，但实现从「改 RLS 角色数组」变为权限点 `cost.read` | P-12 |
| D-27 | 熟豆/成品是否分门店库位 | 放到 Location 模型下：建议加可空 `location_id` 作归属，余额暂不拆 | P-07 |
| D-29 | 幂等键保留多久 | 不变（30 天），作用域从 `(studio, op, key)` 改为 `(tenant, op, key)`，并加 `request_hash` | P-18 |
| D-34 | 小程序网关数据库身份与部署位置 | 维度增加：网关必须先把「哪个小程序 / 哪个渠道」解析到 `tenant_id`；身份选项不变 | P-20、P-25 |
| D-37 | Web 冻结时商品资料、B2B 审核、价格等后台入口放哪 | 入口同时要服务多租户（按 active tenant），不能是三兄弟专用页面 | P-22 |
| D-41 | 价格模型 | 价格表、客户专属价都要带 `tenant_id`；与 SaaS 套餐价格无关 | （DB 设计 §3.2） |
| D-57 | 商品图片存储与域名 | 路径改为 `{tenant_id}/products/…`；白标租户的图片域名需单独评估 | DB 设计 §3.11、P-23 |
| D-58 | 小程序框架与代码位置 | 不变；但若高级版每客户独立小程序，构建需按租户参数化 → 需单独评估 | P-25 |
| D-59 | 微信主体、认证、备案、ICP | 对三兄弟自用不变；对白标客户**需单独评估**（每客户主体/AppID/审核） | P-25、P-30 |
| D-52 | 是否获取手机号 | 不变；SaaS 下增加个人信息合规与数据驻留问题 | P-30 |

### 4.2 不受影响、继续按 P0 提交裁决的 D 条

D-02、D-03、D-04（建议 A 与 P-16 一致）、D-07~D-10、D-12~D-26、D-28、D-30~D-33、D-35、D-36、D-38~D-40、D-42~D-51、D-53~D-56、D-60。这些是单个工作室内部的产品规则，SaaS 不改变它们；裁决结果对所有租户统一生效（不按租户定制，SD-15）。

### 4.3 P 条与 P0 编号对照（快查）

| P | P0 对应 | P | P0 对应 |
|---|---|---|---|
| P-01~P-03 | 无（SaaS 新增） | P-16 | D-04、K-01、R-01~R-04、R-19 |
| P-04、P-05 | D-05、R-08、R-13 | P-17 | R-09、K-07 |
| P-06~P-08 | 无（P-07 ↔ D-27） | P-18 | D-29、R-10、K-11 |
| P-09 | R-31（注：R-31 写线上 19 条，本轮实查为 **17 条**） | P-19 | D-08 |
| P-10 | D-01、R-05~R-07、R-23、R-25、R-36、R-37 | P-20、P-21 | D-34、K-06、R-13 |
| P-11 | D-06、K-02、R-11 | P-22 | D-37、K-09、R-16 |
| P-12 | D-11、R-14、R-22 | P-23~P-25 | D-57~D-59、R-15 |
| P-13、P-14 | 无（SaaS 新增） | P-26~P-29 | 无（SaaS 新增）；P-29 ↔ R-29 |
| P-15 | R-34、R-37 | P-30 | R-28、D-52、D-59 |
