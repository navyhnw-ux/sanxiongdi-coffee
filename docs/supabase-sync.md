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
2. **云端**：在运行环境注入 URL + 可发布密钥 → 中间件要求邮箱登录；`withStudioDb` / `studioApi` 用用户 JWT 拉取/写回 Postgres（RLS：`owner_id = auth.uid()`）。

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

第 9 个 migration：将全部 RLS 策略中的 `auth.uid()` 改为 `(select auth.uid())`（initplan），并为 55 个未索引外键 + 缺失的 `owner_id` 前缀索引补齐。已在空库验证「1–9 连跑」与「先 1–8 再 9」两条路径。

完整 SQL 副本（供 apply）：`/opt/cursor/artifacts/migrations/` 下同名文件。

规格对齐：业务表 `owner_id uuid`；`timestamptz`；全部业务表 RLS；`anon` 无业务权限；`inventory_movements` / `finished_lot_movements` 只追加（无 UPDATE/DELETE 策略 + 触发器）；视图 `v_inventory_balance_snapshot` 使用 `security_invoker = true`；`SECURITY DEFINER` 仅 `private.handle_new_user`（非暴露 schema）。

## 认证与 RLS 模型

- **认证**：邮箱 + 密码，或邮箱 Magic Link（`signInWithOtp`）。工作室内部少数用户；未登录不能读写业务数据（页面重定向 `/login`，API 返回 401）。
- **授权**：不使用可编辑的 `user_metadata`。RLS：`authenticated` 且 `owner_id = auth.uid()`（`profiles` 用 `id = auth.uid()`）。子表经父表 `owner_id` 判定。
- **写路径**：库存过账等走 Route Handler；服务端用 `@supabase/ssr` 带用户 cookie/JWT；禁止前端直接改余额；禁止客户端 `service_role`。
- **数据桥**：云端模式下每次请求将当前用户数据拉到内存 SQLite → 复用既有领域服务 → 成功后 upsert 回 Postgres（流水表 append-only upsert）。

## 本地开发

```bash
cp .env.example .env.local   # 填入 URL 与可发布密钥（勿提交）
npm install
npm run dev                  # http://127.0.0.1:3847
```

无 `.env.local` 时直接 `npm run dev` 即可用 SQLite。

## 验证

无凭据：`npm test && npm run lint && npm run typecheck && npm run build`
