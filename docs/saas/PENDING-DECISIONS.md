# 待裁决事项（PENDING）— 任务书 V1.2 对齐时（M0 仍为 BLOCKED）

> 2026-11-26（UTC+8）更新：与唯一任务书 V1.2 对齐。ADR-007（多 Workspace 成员模型）与 ADR-008（`/tablet` 根布局最小改动）已批准，Bot 不得再将其当作未裁决。P-05 的业务规则已由 ADR-007 裁决，具体触发器/事务实现仍为 **PENDING**。最新产品路线以任务书 Part E 为准（Web SaaS + `/tablet` PWA，第一版在线只读，不开发原生 App，不改变现有 Web 工作台）。
> **M0 仍为 BLOCKED**：本更新只同步已批准决策与产品路线，不构成 M0 验收通过，不代表 H1 已修复，不代表生产操作授权，也不代表完整 iPad P1 已获准开工。
> Bot 不得把以下任何一条当作已批准。编号沿用原文，未重编号。

## 一、任务书 A3 所列 PENDING（P-05 暂行要求已按 V1.2 同步；其余原文照录）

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

## 二、M0 新发现、需用户裁决的事项（新增编号 M0-Q*，不占用 D/K/R/P 编号）

| 编号 | 事项 | 背景（来源类型） | Bot 建议（仅建议） |
|---|---|---|---|
| M0-Q1 | staff 角色 | 任务书 0.2 要求建 staff 测试成员，但 `studio_members_role_check` 只允许 owner/manager/roaster/viewer（已运行，约束导出）。M0 未新建 | 列入 P-11/P-12 角色模型裁决；在裁决前 H1 回归只覆盖现有 4 个角色，staff 路径记为“未覆盖” |
| M0-Q2 | 生产 `ensure_rls` 事件触发器的仓库处理 | 生产有不在迁移历史里的 `ensure_rls` → `public.rls_auto_enable()`，是 `studio_rpc_idempotency` RLS 为开的唯一原因（已运行） | 方案 (a)：追加显式 `enable row level security` 迁移；(b)：文档化为环境前提。倾向 (a)，并把 `rls_auto_enable` 的 anon EXECUTE 纳入 H1 S4 |
| M0-Q3 | 仓库迁移对齐方案（P-09 的具体执行） | 12 文件 → 17 文件；`supabase_auth_rls` 需还原为线上原文（已运行，md5 证实） | 按 `STAGING-MIGRATION-HISTORY-MAP.md` §4 在隔离分支改文件；需批准后才动仓库 migration 文件 |
| M0-Q4 | 是否允许在 **Staging** 上做 `migration repair` / CLI 对齐演练 | Staging 的 schema_migrations 名称同生产、版本号是执行时刻（已运行） | 仅 Staging 允许；生产仍禁止 |
| M0-Q5 | 备份能力 | 两个项目都是 Free、无 PITR；本轮恢复演练是 MCP 逻辑备份 → 本地 Postgres（已运行，局限见 rollback-logs） | 真实数据前按 ADR-006 评估付费 PITR（需用户批准费用）；若需 pg_dump 级备份，需用户在控制台取得 Staging 数据库密码并放入 Staging 专用 secret store |
| M0-Q6 | Auth 配置核对 | MCP 无法读取 Auth 配置；Security Advisor 生产有 `auth_leaked_password_protection`，Staging 无（已运行） | 由用户在控制台截图两边 Auth 设置（注册开关、邮箱验证、泄露密码保护），作为 H1 S12 前置证据；同时回答 P0 遗留问题“生产是否开放公开注册” |
| M0-Q7 | 本地分支基线 commit | 本地 `staging/saas-m0-h1` 基于本地 `af28bd4`（tree `f3e4295…` 与 GitHub main `b5e2ad1` 相同，但 commit SHA 不同，本地无 remote）（已运行） | push 前由负责 push 的一方把 M0 提交 rebase / cherry-pick 到 `b5e2ad1` 上，保证分支父提交是 GitHub main |
| M0-Q8 | Postgres 小版本差异 | 生产 17.11.0.019，Staging 17.12.0.000（已运行） | 接受；H1 若有行为差异单独记录 |
| M0-Q9 | 外键口径 | 本轮实查 public 外键 134 条：→studios 52、→auth.users 4、其余 78；78 中含 1 条自引用 `inventory_documents.reference_document_id`，去掉即 77，与原基线一致（已运行） | M6 逐条输出时明确自引用是否需要复合外键 |
