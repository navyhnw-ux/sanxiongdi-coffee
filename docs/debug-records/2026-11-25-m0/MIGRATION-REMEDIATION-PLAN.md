# Migration 整改方案（仅文档，尚未执行）

本方案不新增、不修改 `supabase/migrations/` 下的任何文件，不运行 repair、`db push`、DDL 或 `execute_sql`。证据表是 `MIGRATIONS.md`；历史建议原文是 `evidence/historical-m0/historical-STAGING-MIGRATION-HISTORY-MAP.md`。两处数字不一致时，以 `MIGRATIONS.md` 在 2026-11-25 只读复核里写下的 Staging 版本和 MD5 为准。切段偏移沿用该历史映射的记录，这次没有重新切文件。

**当前 Staging 的 17 条历史不表示 schema 仍是 M0 基线。** 2026-11-25 只读摘要（`evidence/current/staging-current-summary.json`）是 public/private 函数 31、H1 guard 2、`ensure_rls` 触发器 1。M0 指纹当时是 29 个函数。函数定义差异见文末独立节。

## 1. 三套版本号不要并成一套

| 标识 | 例子 | 含义 |
|---|---|---|
| 仓库文件名前缀 | `20261114` / `20261115` / `20261116`（8 位） | 当前 main 完整提交 `b5e2ad1db8436abaa0eb65be26e764f9a4b953d8`（`MIGRATIONS.md` 首段；不是 MD5）上的 12 个文件 |
| 生产历史版本（M0 记录） | `20261115005939` 等 14 位 | 历史 `schema_migrations`。这次修订没有重查生产 |
| 当前 Staging 版本 | `20261124100545` 等 14 位 | 2026-11-25 只读看到的 17 条。语句 MD5 与生产历史同名条目一致，版本号本身不同 |

按版本 ID 严格对照时，12 个文件名前缀对不上 Staging 的 17 个版本，也对不上生产历史的 17 个版本。这是标识不对齐，不是「业务表缺失」。逻辑名称按切段可以 17/17 对应到 12 个文件。

**拟议的对齐目标（需人工选定，本文不执行）：** 若目的是让仓库文件将来能代表「已在生产历史中出现过的语句」，文件名使用生产历史的 14 位版本。Staging 的 `20261124…` 版本是另一套历史，不能写进生产，也不能在未批准时于 Staging 上 repair。只把仓库改成 Staging 版本是另一个选项，和上一选项互斥，必须单独批准。

本轮未运行 CLI，所以不预测 `db push` 会打印哪一句错误。已知的静态事实只是：8 位前缀不是 14 位历史版本，且多个文件共用 `20261115`。

## 2. 排序与依赖（静态，未执行）

文件名排序是：sprint1 → initplan → sprint2–7 → studios_members → auth_rls → 两个 r82。

Staging / 生产历史的语句顺序是：sprint1–7 → auth_rls → initplan 三段 → studios 四段 → 两个 r82。

静态阅读下的风险：

- initplan 排在第 2，早于它要改写的 sprint2–7 和 auth_rls 对象。
- `studios_members` 的文件名排在 `supabase_auth_rls` 之前。
- 若将来把单文件拆成带生产历史版本号的多个文件，字典序会与历史顺序一致。拆分本身也未执行。

将来若批准改文件：先在隔离分支只改 Git，用 MD5 对照下表，不一致就停止，不接触数据库。回退边界是撤销该 Git 提交。没有数据库变更需要回退，因为这一步不允许执行 SQL。

## 3. 十七项逐条方案

共同栏目：

- **需人工批准：** 是否改仓库文件；改名目标用生产历史版本还是 Staging 版本；是否允许随后在某一环境 repair。三项都未批准。
- **将来验证：** 新文件字节的 MD5 必须等于下表「语句 MD5」，然后才可以讨论在空库重放。重放不在本方案内。
- **回退：** 只改 Git 时，撤销提交即可。任何后来的数据库操作都要另一次批准，并在该次操作前做新备份；不能用本目录里的旧脱敏 tar 充当那次备份。

| 序 | Staging 版本 | 生产历史版本 | 名称 | 仓库文件（现状） | 语句 MD5 | 拟议操作 |
|---|---|---|---|---|---|---|
| 1 | `20261124100545` | `20261115005939` | sprint1_inventory | `20261114_sprint1_inventory.sql` | `b686778b9f068c72a31ed7a4ec41f130` | 内容保持。若批准对齐生产历史，重命名为 `20261115005939_sprint1_inventory.sql` |
| 2 | `20261124100554` | `20261115005950` | sprint2_roast | `20261115_sprint2_roast.sql` | `292fbec74a23466ea85bbd8c97b59bb7` | 同上，目标名 `20261115005950_sprint2_roast.sql` |
| 3 | `20261124100603` | `20261115010000` | sprint3_curves | `20261115_sprint3_curves.sql` | `67abaf6d1385084a51787e63b377391a` | 同上，目标名 `20261115010000_sprint3_curves.sql` |
| 4 | `20261124100613` | `20261115010012` | sprint4_cupping | `20261115_sprint4_cupping.sql` | `12763629722ae2ff6717f08898149a34` | 同上，目标名 `20261115010012_sprint4_cupping.sql` |
| 5 | `20261124100622` | `20261115010027` | sprint5_recipes | `20261115_sprint5_recipes.sql` | `cd14ad12246d46b3192cb723cd1c194e` | 同上，目标名 `20261115010027_sprint5_recipes.sql` |
| 6 | `20261124100632` | `20261115010041` | sprint6_orders | `20261115_sprint6_orders.sql` | `396afe609f19b62974773cef9f8937c5` | 同上，目标名 `20261115010041_sprint6_orders.sql` |
| 7 | `20261124100641` | `20261115010051` | sprint7_suggestions | `20261115_sprint7_suggestions.sql` | `da21c4f7eca27f5d9fe25501a2cbde13` | 同上，目标名 `20261115010051_sprint7_suggestions.sql` |
| 8 | `20261124100650` | `20261115010214` | supabase_auth_rls | `20261115_supabase_auth_rls.sql` | 历史/Staging 语句 `89dddaf5f70d41aa86e6e9c9c9604ae5`；当前 Git 文本 `98f867c3ca3d625f4e2500359fd0ef74` | 见第 4 节。默认拟议是恢复为历史语句字节，而不是保留 Git 现状 |
| 9 | `20261124100700` | `20261115010759` | initplan part1 | 同一文件的记录切段，字符 0–27342 | `761387a7c2f98db3b245d8a6be5a0ed7` | 若批准，拆为 `20261115010759_rls_initplan_and_fk_indexes_part1.sql` |
| 10 | `20261124100710` | `20261115010837` | initplan part2 | 字符 27343–52332 | `aa1664c4a4a34990cf441f4de01cf62c` | 拆为 `20261115010837_rls_initplan_and_fk_indexes_part2.sql` |
| 11 | `20261124100720` | `20261115010852` | initplan part3 | 字符 52333–59218 | `05d910d120245393760cc8682cb4261c` | 拆为 `20261115010852_rls_initplan_and_fk_indexes_part3.sql` |
| 12 | `20261124100730` | `20261115014236` | studios part1 | 字符 0–23561 | `23c3c099c304dcf481ad7ec52a3d326d` | 拆为 `20261115014236_studios_members_part1.sql` |
| 13 | `20261124100740` | `20261115014256` | studios part2 | 字符 23561–33792 | `e1e50d5d1eef9a2daa286c84849ea1f9` | 拆为 `20261115014256_studios_members_part2.sql` |
| 14 | `20261124100749` | `20261115014358` | studios part3 | 字符 33793–59531 | `733e8ee8342d523b0abca4bc8d225759` | 拆为 `20261115014358_studios_members_part3.sql` |
| 15 | `20261124100801` | `20261115014423` | studios part4 | 字符 59532–75314 | `c93fe40fde456ee4bf72c2625e8a5e0f` | 拆为 `20261115014423_studios_members_part4.sql` |
| 16 | `20261124100810` | `20261124080607` | r82_accept_studio_invite | `20261116_r82_accept_studio_invite.sql` | `94499a51432e79d75d98b3e5a20c2c18` | 内容保持。目标名 `20261124080607_r82_accept_studio_invite.sql`。这只对齐历史语句文件，不撤销 H1 对已部署函数的修改 |
| 17 | `20261124100819` | `20261124080617` | r82_inventory_rpc | `20261116_r82_inventory_rpc.sql` | `b477abe8bc0cf35aae9f5fc5827f6487` | 内容保持。目标名 `20261124080617_r82_inventory_rpc.sql` |

第 9–15 项的风险：切段边界来自历史记录，part2 的起点与 part1 的终点在记录里都写了 23561。这次没有重切。将来执行前若 MD5 对不上，停止，不得把「差不多」的文件提交进仓库。

第 1–7、16–17 的风险：只改文件名不会让 Staging 里已有的 14 位版本变成生产版本。未批准的 repair 会把两套历史搅在一起。

## 4. auth_rls 对齐选择

现状：Staging 保存的语句 MD5 是 `89dddaf5f70d41aa86e6e9c9c9604ae5`（32 位），与 M0 记录的生产历史同名语句一致。当前 Git 文件 MD5 是 `98f867c3ca3d625f4e2500359fd0ef74`（32 位，这是仓库文件文本，不是语句 MD5）。`MIGRATIONS.md` 第 39 行只保留摘要 `89dddaf5…` 与 `98f867c3…`，完整值见下方证据，不把摘要当成另一个哈希。历史映射写明仓库文件相对线上原文改过 100 处 `auth.uid()` 写法，并给出字符数 32015 与 31115。这次没有重数这 100 处，也不把字符数当成 MD5。

| 选择 | 内容 | 风险 | 批准前 |
|---|---|---|---|
| A（拟议） | 仓库文件恢复为 MD5 `89dddaf5f70d41aa86e6e9c9c9604ae5` 的历史语句。`(select auth.uid())` 留在其后的 initplan 三段 | 与当前 main 文件不同，需要单独评审差异 | 不改文件 |
| B | 保留现在的 Git 文件 | 文件与 Staging/生产历史语句都不是同一 MD5，不能声称历史已对齐 | 不改文件 |

initplan 三段的语句 MD5 已经与历史一致，不把 auth_rls 的选择和 initplan 的切段混成「文件已经对齐」。

## 5. 不在这 17 条里的对象

### ensure_rls / rls_auto_enable

现状：M0 用 `execute_sql` 在 Staging 执行 `18_m0_env_parity_ensure_rls.sql`，没有写入 `schema_migrations`。历史指纹写明，没有它时 Staging 函数少 `rls_auto_enable`，且 `studio_rpc_idempotency` 的 RLS 与生产历史不一致；执行后 11 类指纹才与当时的生产快照一致。2026-11-25 只读仍看到 `ensure_rls` 触发器 1，函数定义 MD5 `846ec2fbff751d24b890656d63c3a9bf`（`staging-functions-hashes.json`）。这不是第 18 条迁移历史。

风险：把它悄悄算进「17 条已覆盖全部对象」，或在未批准时追加迁移。

拟议（二选一，都未执行）：

- 在 r82 文件之后另增一条显式 RLS 迁移，不依赖平台触发器；版本号必须晚于所选对齐目标的最后一条，且要另批批准。
- 或者只把它写成环境前提，不新增迁移文件。

回退：在文件落地之前没有变更。落地后的回退仍只针对那个未来的 Git 提交，除非另批批准了数据库操作。

### H1 当前变更

现状（2026-11-25 只读，不是本修订新查的）：

- `private.h1_guard_invite` MD5 `45df5518314d4404d7d61bb7d6aa2faf`
- `private.h1_guard_membership` MD5 `8be00598553b3d35cdba9b4f25b0f77f`
- `accept_studio_invite` 当前定义 MD5 `26c3c44ef98ff4c55a08989a74b15b34`
- 历史函数清单中的定义 MD5 是 `b56807a3594c14fa410aa63c91ae2d63`（`prod-function-grants.json`）

历史行数仍是 17。函数个数和 `accept_studio_invite` 定义已经变了。这些不是 M0 验收成绩，也不并进上面 17 项的「拟议操作」。回退 H1 不在本方案里，不能用迁移文件重命名代替。

## 6. MD5 纠错记录（2026-11-25 文档修订）

本节约正的是本文字面值。没有改 `supabase/migrations/`，没有重算数据库。

| 位置 | 修正前 | 修正后 | 证据 |
|---|---|---|---|
| 第 69 行、原第 73 行，历史/Staging 语句 MD5 | `89dddaf5f70d41aa86e6e9c9604ae5`（30 个十六进制字符，少了中间一处 `c9`） | `89dddaf5f70d41aa86e6e9c9c9604ae5`（32 位） | `evidence/current/staging-migration-hashes.json` 版本 `20261124100650`、名称 `supabase_auth_rls`。同一 32 位还见于 `evidence/historical-m0/prod_mig_meta.json`、`apply_plan.json`、`recorded-evidence/schema-before/prod-schema_migrations.json`、`staging-apply-plan.json` 的 `prod_md5`，以及历史 `apply.log` 第 10 行。`MIGRATIONS.md` 第 39 行只有摘要 `89dddaf5…`，摘要的前 8 位与此相同，摘要本身不是完整值 |
| 第 52 行同一语句 MD5 | 已是 `89dddaf5f70d41aa86e6e9c9c9604ae5` | 不改 | 与上一行是同一证据 |
| 第 52、69 行 Git 文件 MD5 | 已是 `98f867c3ca3d625f4e2500359fd0ef74` | 不改 | `evidence/current/github-migration-content-check.json` 中 `20261115_supabase_auth_rls.sql` 的 `md5_text`。`MIGRATIONS.md` 第 39 行摘要 `98f867c3…` 只覆盖前 8 位 |

全文其余十六进制 MD5 均为 32 位，并与 `staging-migration-hashes.json` 的 17 条语句 MD5 逐条相同；表中的 Staging 版本、生产历史版本和单文件名与 `MIGRATIONS.md` 第二节一致。切段行没有单独的仓库文件名，这与 `MIGRATIONS.md` 的「同一文件分段」一致。没有发现第二处长度不为 32 的 MD5。第 11 行原先的 `b5e2ad1` 是提交 SHA 的 7 位摘要，不是 MD5；已换成 `MIGRATIONS.md` 给出的完整 40 位提交 SHA。字符数 32015 与 31115 仍只是历史映射里的引用，这次没有重数。

## 7. 本方案明确不做

- 不修改仓库迁移文件，不生成那 17 个新文件。
- 不在 Staging 或生产执行 repair、`db push`、DDL。
- 不把当前 17 条说成 schema 未变。
- 不把 H1 结果写成 M0 已通过。
