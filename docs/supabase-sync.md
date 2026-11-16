# Supabase 云同步（电脑 / 手机同一套业务数据）

## 目标

- **无凭据**：本地 SQLite 回退（CI、离线预览、单机 `npm run dev`）。
- **有凭据**：Postgres + Auth + RLS；同一部署网址下，电脑与手机共享库存 / 曲线 / 生产 / 订单等业务数据。
- **机边 USB/串口**：仍只在插着烘豆机的电脑上直连；云端只同步已保存的曲线与业务记录，不假装远程直连烘豆机。

## 环境变量

| 变量 | 用途 | 是否可公开 |
|------|------|------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL，如 `https://ehtorkecueqatwympgsy.supabase.co` | 是 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 可发布密钥（publishable / anon） | 是（受 RLS 约束） |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 兼容旧名；若已设 `PUBLISHABLE_KEY` 可省略 | 是 |

**禁止**写入仓库或截图：`service_role`、数据库密码、任何私钥。`.env.local` 已在 `.gitignore`；只提交 `.env.example` 占位符。

### 切换方式

1. **本地 SQLite（默认）**：不设置上述变量 → 不强制登录，数据写 `.data/*.sqlite`。
2. **云端**：在运行环境注入 URL + 可发布密钥 → 中间件要求邮箱登录；`withStudioDb` / `studioApi` 用用户 JWT 按 **`studio_id` + 成员角色** 拉取/写回 Postgres（RLS：`private.is_studio_member` / `has_studio_role`）。读路径（`studioApiRead` / `withStudioDb` 默认）只 pull 不 push。

本仓库 CI / `npm test` 走无凭据路径。

## Migration 清单（父助手 MCP apply，本代理不 apply）

按文件名顺序执行。已在 **Supabase Postgres 17.11** 镜像（含真实 `auth` schema）上空库按序验证通过。

| 顺序 | 路径 | migration 名 |
|------|------|----------------|
| 1 | `supabase/migrations/20261114_sprint1_inventory.sql` | `sprint1_inventory` |
| 2 | `supabase/migrations/20261115_sprint2_roast.sql` | `sprint2_roast` |
| 3 | `supabase/migrations/20261115_sprint3_curves.sql` | `sprint3_curves` |
| 4 | `supabase/migrations/20261115_sprint4_cupping.sql` | `sprint4_cupping` |
| 5 | `supabase/migrations/20261115_sprint5_recipes.sql` | `sprint5_recipes` |
| 6 | `supabase/migrations/20261115_sprint6_orders.sql` | `sprint6_orders` |
| 7 | `supabase/migrations/20261115_sprint7_suggestions.sql` | `sprint7_suggestions` |
| 8 | `supabase/migrations/20261115_supabase_auth_rls.sql` | `supabase_auth_rls` |
| 9 | `supabase/migrations/20261115_rls_initplan_and_fk_indexes.sql` | `rls_initplan_and_fk_indexes` |
| 10 | `supabase/migrations/20261115_studios_members.sql` | `studios_members` |
| 11 | `supabase/migrations/20261116_r82_accept_studio_invite.sql` | `r82_accept_studio_invite`（**待用户确认后再 apply**） |
| 12 | `supabase/migrations/20261116_r82_inventory_rpc.sql` | `r82_inventory_rpc`（**待用户确认后再 apply**） |

第 9 个 migration：将全部 RLS 策略中的 `auth.uid()` 改为 `(select auth.uid())`（initplan），并为 55 个未索引外键 + 缺失的 `owner_id` 前缀索引补齐。已在空库验证「1–9 连跑」与「先 1–8 再 9」两条路径。

第 10 个 migration：工作室共享模型（`studios` / `studio_members` / `studio_invites`），业务表加 `studio_id` 并回填，RLS 改为 `private.is_studio_member` / `private.has_studio_role`（SECURITY DEFINER，`search_path = ''`，`(select auth.uid())`）。配方明细对 `viewer` 不可读。已验证空库 1→10 与「先 1–9 再 10」。

第 11 个 migration（R8.2）：`accept_studio_invite(token_hash)` SECURITY DEFINER RPC，修复受邀人尚未入会时无法 INSERT `studio_members` 的鸡生蛋 RLS。库存原子写见 [`docs/r82-inventory-rpc.md`](./r82-inventory-rpc.md)（方案阶段，无线上 apply）。

### 远程 migration 9 拆分对齐（重要）

远程历史里 migration 9 曾被拆成三份应用：

- `rls_initplan_and_fk_indexes_part1`
- `rls_initplan_and_fk_indexes_part2`
- `rls_initplan_and_fk_indexes_part3`

仓库里仍是单文件 `20261115_rls_initplan_and_fk_indexes.sql`。在任何人运行 `supabase db push` 之前，请先在远程 `supabase_migrations.schema_migrations`（或 Dashboard Migrations）把这三份标记为已与仓库单文件等价，或手工插入一条 `rls_initplan_and_fk_indexes` 记录并确认内容一致，避免 push 重复执行或版本漂移。然后再 apply `studios_members`。

完整 SQL 副本（供 apply）：`/opt/cursor/artifacts/migrations/` 下同名文件。

规格对齐：业务表保留 `owner_id`（写入兼容）并新增 `studio_id`；`timestamptz`；全部业务表 RLS；`anon` 无业务权限；`inventory_movements` / `finished_lot_movements` 只追加；视图 `v_inventory_balance_snapshot` 使用 `security_invoker = true`；`SECURITY DEFINER` 仅 `private.*` 助手（非暴露 schema）。

## 认证与 RLS 模型

- **认证**：邮箱 + 密码，或邮箱 Magic Link（`signInWithOtp`）。工作室内部少数用户；未登录不能读写业务数据（页面重定向 `/login`，API 返回 401）。欢迎页 `/welcome` 公开。
- **授权**：工作室成员角色 `owner` / `manager` / `roaster` / `viewer`。RLS：`private.is_studio_member(studio_id)`；写入用 `private.has_studio_role(...)`。`viewer` 可读业务台账，不可读写配方明细（`recipe_versions` / `recipe_ingredients`）。
- **邀请**：Route Handler 用用户 JWT 生成邀请；`token` 仅存 SHA-256 哈希；接受邀请走 `accept_studio_invite` RPC（待 apply）。邮件发送未接入，UI 提供可复制链接。禁止客户端 `service_role`。
- **写路径**：库存过账等走 Route Handler；服务端用 `@supabase/ssr` 带用户 cookie/JWT；禁止前端直接改余额。云端库存最终裁决者见 [`docs/r82-inventory-rpc.md`](./r82-inventory-rpc.md)。
- **数据桥**：云端模式下按 **`studio_id`** 将当前工作室数据拉到内存 SQLite（`owner_id` 仍作审计/本地过滤，取工作室老板 user_id）→ 复用既有领域服务 → **仅写路径** upsert 回 Postgres（流水表 append-only upsert）。读路径不整库 push。设置 → 数据同步 页展示连接状态与手动同步。

## 本地开发

```bash
cp .env.example .env.local   # 填入 URL 与可发布密钥（勿提交）
npm install
npm run dev                  # http://127.0.0.1:3847
```

无 `.env.local` 时直接 `npm run dev` 即可用 SQLite。

## 验证

无凭据：`npm test && npm run lint && npm run typecheck && npm run build`
