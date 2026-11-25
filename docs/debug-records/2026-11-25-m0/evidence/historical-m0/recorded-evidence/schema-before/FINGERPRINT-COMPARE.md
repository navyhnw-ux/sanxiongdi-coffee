# 生产 vs Staging 结构指纹比对（已运行）

查询：`query-fingerprint.sql`（只读；对排序后的对象定义文本取 md5）。生产与 Staging 执行同一查询。

| 类别 | 生产 n / md5 | Staging（17 条迁移后） | Staging（+环境对齐后） |
|---|---|---|---|
| tables | 54 / 4d288415… | 54 / 一致 | 一致 |
| columns | 581 / 1d2e3ab6… | 一致 | 一致 |
| constraints | 269 / 63c7ab39… | 一致 | 一致 |
| indexes | 228 / 98d2a10c… | 一致 | 一致 |
| policies | 205 / 057e32e9… | 一致 | 一致 |
| functions（public+private，含 ACL/secdef/config/定义 md5） | 29 / a1950ab1… | **28 / 0452a734…（缺 public.rls_auto_enable）** | 29 / a1950ab1… 一致 |
| triggers（public/private + auth.users） | 5 / 72fabd60… | 一致 | 一致 |
| table_grants（anon/authenticated/PUBLIC/service_role） | 798 / 81eefbeb… | 一致 | 一致 |
| views | 1 / 615e0f12… | 一致 | 一致 |
| rls_flags | 54 / 761b18e7… | **d695fe07…（studio_rpc_idempotency RLS 关闭）** | 761b18e7… 一致 |
| storage buckets/objects | 0 | 0 | 0 |

## 唯一差异的解释（已运行 + 静态审查）

生产存在一个**不在 schema_migrations、也不在仓库**里的平台级对象：事件触发器 `ensure_rls`（ddl_command_end，CREATE TABLE / CREATE TABLE AS / SELECT INTO）→ `public.rls_auto_enable()`（owner postgres，SECURITY DEFINER，search_path=pg_catalog）。它会给 public 下新建的表自动开 RLS。这正是生产 `studio_rpc_idempotency`（由 r82_inventory_rpc 新建、迁移里没写 `enable row level security`）RLS 为开启的原因。新建的 Staging 项目没有该触发器。

处理：在 Staging 用 `execute_sql`（不写入 Staging 的 schema_migrations）逐字复刻该函数与事件触发器，并对 `studio_rpc_idempotency` 执行其当时的效果（ENABLE RLS）。脚本：`staging-apply-sql/18_m0_env_parity_ensure_rls.sql`。之后 11/11 类别一致。**生产未做任何改动。**

## 其他已知环境差异（不影响 public/private 指纹）

- Postgres 小版本：生产 17.11.0.019，Staging 17.12.0.000。
- Security Advisor：生产多 1 条 `auth_leaked_password_protection`（WARN）；Staging 无此条。Auth 配置无法经 MCP 读取，差异原因待控制台核对（与 H1 S12 相关）。
- Staging 的 `supabase_migrations.schema_migrations` 由 apply_migration 写入 17 条，**名称与生产一致但 version 为 Staging 执行时刻**（20261124 10:0x UTC），不是生产版本号。
