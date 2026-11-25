# Staging 环境检查（M0 / 任务 0.1）

> 记录时间：2026-11-24 18:02–18:20（UTC+8）。来源类型按行标注。本文件不含任何密钥、连接串或密码。

## 1. 项目身份

| 项 | 生产 | Staging | 来源 |
|---|---|---|---|
| 项目名 | navyhnw-ux's Project | `threebro-coffee-staging` | 已运行（list_projects / get_project） |
| 项目 ref | `ehtorkecueqatwympgsy` | `dcxnzyylpzjnalqdpwpt` | 已运行 |
| 组织 | ywezbtyckylcpsphtswy（plan=free） | 同一组织 | 已运行（get_organization） |
| 区域 | ap-southeast-1 | ap-southeast-1 | 已运行 |
| 数据库版本 | Postgres 17.11.0.019（engine 17） | Postgres 17.12.0.000（engine 17，`PostgreSQL 17.12 on aarch64`） | 已运行 |
| 状态 | ACTIVE_HEALTHY | ACTIVE_HEALTHY | 已运行 |
| API URL | （不在此复述） | `https://dcxnzyylpzjnalqdpwpt.supabase.co` | 已运行 |
| Auth URL | — | `https://dcxnzyylpzjnalqdpwpt.supabase.co/auth/v1` | 已运行（8 个合成用户密码登录 200） |
| Storage URL | — | `https://dcxnzyylpzjnalqdpwpt.supabase.co/storage/v1` | 静态（按 Supabase 约定，本轮未调用） |
| 套餐 | Free | Free（get_cost = $0/月，confirm_cost 后创建） | 已运行 |
| 备份能力 | Free，无 PITR | Free，无 PITR；本轮不依赖平台备份，改做逻辑备份 + 恢复演练（见 rollback-logs/） | 已运行 / 设计说明 |
| created_at（API 返回） | 2026-11-14T19:38:23Z | 2026-11-24T08:45:39Z（= 16:45 UTC+8；与实际创建时刻约 18:04 UTC+8 不一致，以 API 原值记录，原因未知） | 已运行 |

版本差异：Staging 17.12 比生产 17.11 高一个小版本（平台新建项目默认版本，无法选择）。本轮 schema 指纹 11/11 一致，未发现因此产生的对象差异；H1 时如遇行为差异需单独记录。

## 2. 环境隔离

| 检查 | 结果 | 来源 |
|---|---|---|
| 仓库是否有指向生产的 `.env*` | 仅 `.env.example`；无 `.env.local` / `.env`。`rg` 生产 ref 只命中 `docs/supabase-sync.md`（文档） | 已运行 |
| box 环境变量是否默认指向生产 | 无 SUPABASE_* / DATABASE_URL 变量 | 已运行 |
| Staging 密钥存放 | 未写入仓库、文档、日志。测试用 publishable key 与合成用户密码只在 box 本地私有目录（权限 600，仓库外），可随时经 Supabase MCP `get_publishable_keys` 重新获取；未获取、未使用 service_role / secret key | 已运行 |
| 生产 service_role 是否被复制 | 否，本轮从未读取任何 secret key | 已运行 |
| Vercel 环境变量 | 未触碰（本轮无 Vercel 调用） | 已运行（调用记录） |
| 写操作目标 | 所有 apply_migration / 写入型 execute_sql 的 project_id 均为 `dcxnzyylpzjnalqdpwpt`；见 test-logs/staging-apply.log | 已运行 |

## 3. 生产只读操作清单（无写入证据）

对 `ehtorkecueqatwympgsy` 本轮只调用了：`list_projects`、`list_migrations`、`get_advisors(security)`，以及 `execute_sql` 的纯 SELECT 查询（schema_migrations 计数/元数据/逐行哈希、pg_catalog / information_schema / pg_policies / pg_proc / pg_event_trigger / storage.buckets 元数据、各表 `count(*)`）。全部查询文本见 `schema-before/query-*.sql`。未调用 apply_migration、未执行 DDL/DML、未改 schema_migrations、RLS、函数、Auth 配置。

复核：生产 `schema_migrations` 仍为 17 条（最后 `20261124080617`），行数仍为 auth.users 1 / profiles 1 / studios 1 / studio_members 1 / locations 1，其余 0（schema-before/prod-rowcounts.json），与 11-24 基线一致，说明本轮未对生产产生写入。
