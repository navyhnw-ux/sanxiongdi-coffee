# Staging 基线报告（M0 验收报告）

- 日期：2026-11-24（UTC+8），执行窗口约 18:02–18:25
- 执行：Bot 0（本轮 M0 由 Bot 0 单线执行；未并行派 Bot 1–4，因此不存在多 Bot 同改一个文件）
- 边界：`STAGING-EXECUTION-PLAN.md`（任务书原文）。本轮只做 M0；**H1 未开始**。
- 来源类型标注：〔运行〕已运行 / 〔静态〕静态审查 / 〔设计〕设计建议 / 〔外部〕待外部设备或控制台验证

## 1. Staging 项目（任务 0.1）

| 项 | 值 |
|---|---|
| 名称 / ref | `threebro-coffee-staging` / `dcxnzyylpzjnalqdpwpt` 〔运行〕 |
| 区域 | ap-southeast-1（同生产）〔运行〕 |
| 版本 | PostgreSQL 17.12.0.000（生产 17.11.0.019）〔运行〕 |
| 套餐 / 费用 | Free；`get_cost` = $0/月 → `confirm_cost` → `create_project` 〔运行〕 |
| 备份能力 | Free 无 PITR；以 MCP 逻辑备份 + 本地恢复演练替代 〔运行〕 |
| 密钥 | 未写入仓库/文档/日志；可经 Supabase MCP 重新获取 publishable key；未读取任何 secret/service_role key 〔运行〕 |

详见 `evidence/staging/environment-check.md`。

## 2. GitHub 基线（任务 0.3）

GitHub main = `b5e2ad1db8436abaa0eb65be26e764f9a4b953d8`，tree `f3e42954069cfb60479c4dd7050e0ef5dbbf66a0`（cursor-github get_branch）〔运行〕。本地基线 `af28bd4` tree 相同 〔运行〕。**与 11-24 基线无差异。** 注：本地 commit SHA ≠ GitHub SHA（见 PENDING M0-Q7）。

## 3. 生产复核（任务 0.3，全部只读）

| 项 | 11-24 基线 | 本轮实查 | 差异 | 来源 |
|---|---|---|---|---|
| schema_migrations 条数 | 17（P0 R-31 写 19） | **17**（list_migrations + count(*) 一致；20261115005939 … 20261124080617） | 无；R-31 的 19 有误 | 〔运行〕 |
| 仓库 migration 文件 | 12 | 12 | 无 | 〔运行〕 |
| public 基表 / 视图 | 54 / 1 | 54 / 1 | 无 | 〔运行〕 |
| 业务表 `studio_id` 可空 | 49 张均可空 | 52 张有 studio_id，其中 49 张可空；3 张 NOT NULL：studio_invites、studio_members、studio_rpc_idempotency | 无 | 〔运行〕 |
| owner_id 开头的唯一键 | 23 张表 | 26 条约束，分布在 23 张表 | 无 | 〔运行〕 |
| 复合外键 | 0 | 0（public 外键共 134：→studios 52、→auth.users 4、其余 78 = 77 + 1 条自引用） | 无 | 〔运行〕 |
| RLS 状态 | 54 张均开 | 54/54 开启；策略 205 条 | 无 | 〔运行〕 |
| 函数权限 | anon 可执行 SECURITY DEFINER（S4） | public+private 29 个函数；SECURITY DEFINER 26 个，其中 anon 可执行 22 个；全部函数 anon 可执行 25 个 | 无（新增认知：其中含平台函数 `rls_auto_enable`） | 〔运行〕 |
| 幂等表 anon 表级权限（S7） | 有 SELECT | anon 对 `studio_rpc_idempotency` 有全部表权限（含 SELECT）；表 RLS 开且无策略 | 无 | 〔运行〕 |
| Storage | 0 bucket / 0 object / 0 policy | 0 / 0 / 0 | 无 | 〔运行〕 |
| 行数 | auth.users 1、profiles 1、studios 1、studio_members 1、locations 1，其余 0 | 相同（+ auth.identities 1） | 无 | 〔运行〕 |
| 迁移外对象 | 未记录 | 事件触发器 `ensure_rls` → `public.rls_auto_enable()` | **新发现**（不是结构变化，是此前未记录） | 〔运行〕 |
| Auth 配置摘要 | — | MCP 无读取接口；Advisor 显示生产泄露密码保护未开 | 待控制台核对 | 〔外部〕 |

结论：生产结构与 11-24 基线一致，未发现需要暂停的结构变化（Stop-Ship #3 未触发；唯一新事项已解释，见迁移映射 §3）。导出物：`evidence/staging/schema-before/`、`policy-snapshots/`、`function-grants/`。

## 4. Staging 建库（任务 0.2）

- 按**生产执行顺序**（非文件名顺序）应用 17 段 SQL，每段 md5 与生产 schema_migrations 中的原文一致 〔运行〕；随后 1 个 Staging 专用环境对齐脚本（复刻 `ensure_rls`）〔运行〕。
- 结构指纹 11 类（表、列、约束、索引、策略、函数、触发器、表授权、视图、RLS 标志、Storage）生产 = Staging 〔运行〕。见 `evidence/staging/schema-before/FINGERPRINT-COMPARE.md`。
- 合成数据：Tenant A / Tenant B 各一个 Workspace，各含 owner/manager/roaster/viewer；staff 不存在，未新建（M0-Q1）〔运行〕。

## 5. M0 验收（逐项）

| 验收项 | 结果 | 证据 |
|---|---|---|
| Staging 可登录 | **通过**〔运行〕：8 个合成用户经 Auth API 密码登录全部 200；错误密码 400 invalid_credentials | `evidence/staging/test-logs/staging-login-visibility.log` |
| 环境隔离 | **通过**〔运行〕：独立项目 ref；仓库无 .env 指向生产；无生产密钥使用；所有写操作 project_id = Staging；Vercel 未触碰。〔外部〕Vercel staging 环境变量本轮未建（不需要） | `evidence/staging/environment-check.md`、`test-logs/staging-apply.log` |
| 基线可复核 | **通过**〔运行〕：GitHub commit/tree、迁移 17 条、49 表/唯一键/外键/RLS/函数/Storage 全部重新查询，查询文本入库可重跑 | 本报告 §2–3；`evidence/staging/schema-before/query-*.sql` |
| 备份恢复演练成功 | **通过**〔运行〕，有局限：MCP 逻辑备份（SHA-256 `846113be…cf21`）→ 本地空 PostgreSQL 17.12 → 23/23 对象与行数一致、8/8 表行内容一致。局限：非 pg_dump、非 Supabase 平台恢复、Auth/Storage 服务未覆盖 | `evidence/staging/rollback-logs/BACKUP-RESTORE-DRILL.md` |
| 迁移差异清单完整 | **通过**〔运行 + 设计〕：17/17 逐条映射到仓库文件，含差异与建议；另列 1 个迁移外对象 | `docs/saas/STAGING-MIGRATION-HISTORY-MAP.md` |
| 无生产写入证据 | **通过**〔运行〕：生产只调用只读接口与 SELECT；复查迁移仍 17 条、行数不变 | `environment-check.md` §3；`schema-before/prod-rowcounts.json` |

## 6. 测试状态（不得虚报）

| 项 | 状态 |
|---|---|
| Staging 登录 / 基本可见性冒烟 | 已运行（非对抗测试） |
| 备份恢复演练 | 已运行 |
| RLS A/B 对抗、越权、IDOR、并发、幂等 | 设计但未运行（H1/M7/B6） |
| Vitest / tsc | 未运行（本轮仅文档，无代码变更；工作副本无 node_modules） |
| iPad / 小程序真机 | 待外部设备验证（不在 M0 范围） |

## 7. Stop-Ship 自检（B9）

1 项目身份可确认 ✔；2 未用生产密钥 ✔；3 迁移历史可解释、schema 与基线一致 ✔；4 恢复演练成功 ✔；5–9 属 H1 及以后，未进入；10 未发生生产写入、付费升级、真实数据导入或部署 ✔。

## 8. 需用户批准的下一步（只列出，未执行）

1. 审阅本 M0 结果包，确认是否进入 H1（Staging 安全热修复演练 S1/S2/S4/S6/S7/S13 + S12）。
2. 裁决 `PENDING-DECISIONS.md` 中 M0-Q1～Q9，尤其 Q2（ensure_rls 处理）、Q3（仓库迁移文件 12→17 对齐）、Q4（是否允许在 Staging 演练 repair）。
3. 是否由用户在控制台核对两边 Auth 配置（注册开关 / 邮箱验证 / 泄露密码保护）并提供截图（M0-Q6）。
4. push 分支 `staging/saas-m0-h1`（由用户/父代理处理；建议先 rebase 到 GitHub `b5e2ad1`）。
5. 费用类：PITR 套餐评估与升级（ADR-006，需用户另行批准费用）。
