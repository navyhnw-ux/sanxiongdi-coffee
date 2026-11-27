# Staging 迁移历史映射表（M0 / 任务 0.4）

> 状态：**设计建议**，只在隔离分支提出，未改任何数据库里的 `schema_migrations`，未运行 `db push` / `migration repair`（P-09 仍 PENDING）。
> 证据：生产 `list_migrations` 与 `select count(*) from supabase_migrations.schema_migrations` 均为 **17**（已运行）；逐条 md5/字符数/首尾片段/逐行哈希比对（已运行，`evidence/staging/schema-before/prod-schema_migrations.json`、`staging-apply-plan.json`）。

## 0. 定论

- 线上 `schema_migrations` = **17 条**（已运行，两种查询一致）。P0 R-31 的“19 条”有误；SaaS 文档的 17 条正确。19 的来源在 P0 后端审计原文中无查询证据，推测为笔误或把仓库/其他计数混入（推测，未证实）。
- 仓库 `supabase/migrations/` = **12 个文件**。17 = 10 个单文件 + `rls_initplan_and_fk_indexes` 拆 3 段 + `studios_members` 拆 4 段。
- 17 条线上 SQL 全部能由仓库内容**逐字节**还原（16 条直接取文件或文件切段，1 条 `supabase_auth_rls` 需撤销 c98f68e 的文本替换）。Staging 就是用这 17 段按线上顺序建的，结构指纹与生产 11/11 一致（已运行）。

## 1. 执行顺序必须按生产，不能按文件名排序

按文件名字典序，仓库会以这个顺序执行：
1. `20261114_sprint1_inventory.sql`
2. `20261115_rls_initplan_and_fk_indexes.sql`
3. `20261115_sprint2_roast.sql`
4. `20261115_sprint3_curves.sql`
5. `20261115_sprint4_cupping.sql`
6. `20261115_sprint5_recipes.sql`
7. `20261115_sprint6_orders.sql`
8. `20261115_sprint7_suggestions.sql`
9. `20261115_studios_members.sql`
10. `20261115_supabase_auth_rls.sql`
11. `20261116_r82_accept_studio_invite.sql`
12. `20261116_r82_inventory_rpc.sql`

问题：
- `20261115_rls_initplan_and_fk_indexes.sql` 会排在第 2 位，早于 sprint2–7 与 `supabase_auth_rls`；它要改写的表和策略那时还不存在，**会失败或产生不同结果**（静态审查，未实测）。
- `20261115_studios_members.sql` 排在 `20261115_supabase_auth_rls.sql` 之前（字母 t < u），同样颠倒依赖。
- 日期前缀只有 8 位，Supabase CLI 以整串作版本号，与线上 14 位版本号全部对不上，`db push` 会把 12 个文件都当成“未执行”重放（静态审查，依据 CLI 以文件名前缀为版本号的行为，未实测）。

**Staging 实际执行顺序 = 下表“生产顺序”列（1→17），不是文件名顺序。** 之后再执行 1 个 Staging 专用环境对齐脚本（第 18 项，见 §3）。

## 2. 逐条映射

| 生产顺序 | 线上版本 | 线上名称 | 仓库文件 | 文件名排序位置 | 差异 | 建议处理（只提方案） |
|---|---|---|---|---|---|---|
| 1 | `20261115005939` | sprint1_inventory | `20261114_sprint1_inventory.sql` | 1 | 内容逐字节一致；仅版本号/文件名不同 | 版本号不一致（文件 20261114 vs 线上 20261115005939）。建议：重命名为 `20261115005939_sprint1_inventory.sql`，内容不动 |
| 2 | `20261115005950` | sprint2_roast | `20261115_sprint2_roast.sql` | 3 | 内容逐字节一致；文件名日期前缀 20261115 与线上 14 位版本号不同 | 重命名为 `20261115005950_sprint2_roast.sql` |
| 3 | `20261115010000` | sprint3_curves | `20261115_sprint3_curves.sql` | 4 | 内容逐字节一致；文件名日期前缀 20261115 与线上 14 位版本号不同 | 重命名为 `20261115010000_sprint3_curves.sql` |
| 4 | `20261115010012` | sprint4_cupping | `20261115_sprint4_cupping.sql` | 5 | 内容逐字节一致；文件名日期前缀 20261115 与线上 14 位版本号不同 | 重命名为 `20261115010012_sprint4_cupping.sql` |
| 5 | `20261115010027` | sprint5_recipes | `20261115_sprint5_recipes.sql` | 6 | 内容逐字节一致；文件名日期前缀 20261115 与线上 14 位版本号不同 | 重命名为 `20261115010027_sprint5_recipes.sql` |
| 6 | `20261115010041` | sprint6_orders | `20261115_sprint6_orders.sql` | 7 | 内容逐字节一致；文件名日期前缀 20261115 与线上 14 位版本号不同 | 重命名为 `20261115010041_sprint6_orders.sql` |
| 7 | `20261115010051` | sprint7_suggestions | `20261115_sprint7_suggestions.sql` | 8 | 内容逐字节一致；文件名日期前缀 20261115 与线上 14 位版本号不同 | 重命名为 `20261115010051_sprint7_suggestions.sql` |
| 8 | `20261115010214` | supabase_auth_rls | `20261115_supabase_auth_rls.sql` | 10 | 内容不同（仓库 32015 字符 vs 线上 31115）；还原后 md5 89dddaf5 = 线上 | 内容不一致：仓库文件在 c98f68e 被改过（100 处 `auth.uid()`→`(select auth.uid())`，首行注释同改）。把仓库文件逐字还原为线上版本（已在 Staging 证实 md5 一致，见 staging-apply-sql/08），initplan 优化本来就由 part1–3 完成 |
| 9 | `20261115010759` | rls_initplan_and_fk_indexes_part1 | `20261115_rls_initplan_and_fk_indexes.sql` | 2 | 线上拆成多段；本段 = 仓库文件 Python 字符偏移 0-27342 字符，逐字节一致（md5 761387a7） | 把仓库单文件拆成 `20261115010759_rls_initplan_and_fk_indexes_part1.sql`，按段原样切分（切点已验证） |
| 10 | `20261115010837` | rls_initplan_and_fk_indexes_part2 | `20261115_rls_initplan_and_fk_indexes.sql` | 2 | 线上拆成多段；本段 = 仓库文件 Python 字符偏移 27343-52332 字符，逐字节一致（md5 aa1664c4） | 把仓库单文件拆成 `20261115010837_rls_initplan_and_fk_indexes_part2.sql`，按段原样切分（切点已验证） |
| 11 | `20261115010852` | rls_initplan_and_fk_indexes_part3 | `20261115_rls_initplan_and_fk_indexes.sql` | 2 | 线上拆成多段；本段 = 仓库文件 Python 字符偏移 52333-59218 字符，逐字节一致（md5 05d910d1） | 把仓库单文件拆成 `20261115010852_rls_initplan_and_fk_indexes_part3.sql`，按段原样切分（切点已验证） |
| 12 | `20261115014236` | studios_members_part1 | `20261115_studios_members.sql` | 9 | 线上拆成多段；本段 = 仓库文件 Python 字符偏移 0-23561 字符，逐字节一致（md5 23c3c099） | 把仓库单文件拆成 `20261115014236_studios_members_part1.sql`，按段原样切分（切点已验证） |
| 13 | `20261115014256` | studios_members_part2 | `20261115_studios_members.sql` | 9 | 线上拆成多段；本段 = 仓库文件 Python 字符偏移 23561-33792 字符，逐字节一致（md5 e1e50d5d） | 把仓库单文件拆成 `20261115014256_studios_members_part2.sql`，按段原样切分（切点已验证） |
| 14 | `20261115014358` | studios_members_part3 | `20261115_studios_members.sql` | 9 | 线上拆成多段；本段 = 仓库文件 Python 字符偏移 33793-59531 字符，逐字节一致（md5 733e8ee8） | 把仓库单文件拆成 `20261115014358_studios_members_part3.sql`，按段原样切分（切点已验证） |
| 15 | `20261115014423` | studios_members_part4 | `20261115_studios_members.sql` | 9 | 线上拆成多段；本段 = 仓库文件 Python 字符偏移 59532-75314 字符，逐字节一致（md5 c93fe40f） | 把仓库单文件拆成 `20261115014423_studios_members_part4.sql`，按段原样切分（切点已验证） |
| 16 | `20261124080607` | r82_accept_studio_invite | `20261116_r82_accept_studio_invite.sql` | 11 | 内容逐字节一致；仅版本号/文件名不同 | 版本号不一致（文件 20261116 vs 线上 20261124080607）。建议：重命名为线上版本号 |
| 17 | `20261124080617` | r82_inventory_rpc | `20261116_r82_inventory_rpc.sql` | 12 | 内容逐字节一致；仅版本号/文件名不同 | 版本号不一致（文件 20261116 vs 线上 20261124080617）。建议：重命名为线上版本号 |

## 3. 不在迁移历史里的生产对象

| 对象 | 说明 | 建议 |
|---|---|---|
| 事件触发器 `ensure_rls` + 函数 `public.rls_auto_enable()` | 平台级“新表自动开 RLS”（owner postgres）；导致生产 `studio_rpc_idempotency` RLS 为开，虽然迁移没写。新建的 Staging 没有它 | Staging 已用 `18_m0_env_parity_ensure_rls.sql` 复刻（未记入 Staging 的 schema_migrations）。仓库方案二选一，待裁决：(a) 在 r82_inventory_rpc 之后追加一个迁移显式 `enable row level security`（不依赖平台开关）；(b) 文档化为环境前提。另：`rls_auto_enable` 对 anon 可执行，进入 H1 S4 的函数清单 |

## 4. 建议的仓库对齐方案（P-09 候选，未执行）

1. 在隔离分支把 12 个文件改成 17 个，文件名 = `<线上 14 位版本>_<线上名称>.sql`，内容 = 上表逐字节内容（Staging 已验证 md5）。
2. `supabase_auth_rls` 还原为线上原文；(select auth.uid()) 优化保留在 part1–3 中（线上就是这样）。
3. 追加 §3 的显式 RLS 迁移（若选 a），版本号晚于 20261124080617。
4. 验证：在**新的空 Staging 或本地**用 `supabase db reset`/逐文件执行，得到与生产相同的指纹；`supabase migration list` 对 Staging 显示 17 条全部“已同步”。
5. 生产侧：在映射审查 + Staging 完整验证 + 用户另行批准之前，不运行 `db push`、`migration repair`，不写 `schema_migrations`。

注意：Staging 的 schema_migrations 当前 17 条名称同生产，但 version 是 Staging 执行时刻；若要在 Staging 演练 CLI 对齐，需先决定是否允许在 Staging 上 repair（仅 Staging，属 P-09 范围）。
