# Migration 逐项核对（本轮只读）

来源：[已执行·本轮只读] Staging list_migrations + schema_migrations 的 SELECT 哈希、GitHub main 目录及 blob SHA；[已执行·历史M0] 生产迁移原文摘要/MD5与 apply_plan。**本轮未访问生产。**

当前 main `b5e2ad1db8436abaa0eb65be26e764f9a4b953d8`，tree `f3e42954069cfb60479c4dd7050e0ef5dbbf66a0`。与 M0 基线一致。

## 一、当前仓库 12 文件

| 文件名排序 | 文件 | 字节数 | 当前 GitHub blob SHA | 文件 SHA-256 |
|---|---|---|---|---|
| 1 | 20261114_sprint1_inventory.sql | 4842 | `43f61e0523b41fc44e3ce1591838b04a9c2fca2f` | `36b79dcf6f6b29bb509e5c96396f5035060ca67ccb55c67b0b816a2dd41d23f4` |
| 2 | 20261115_rls_initplan_and_fk_indexes.sql | 59218 | `09c5bec7b4cef413254408fac8268c26c96bec3d` | `17fa89768c59103d3d3d20b402b2d34f090ed62f5512159fe18c648dc9497267` |
| 3 | 20261115_sprint2_roast.sql | 2695 | `a2e8482fff3f382e1f3d67c467e9202b1170109e` | `7ac41f78d38456be46702cb31b0ecad051b856702cc0f1f895aa64cc21ebd677` |
| 4 | 20261115_sprint3_curves.sql | 1415 | `5fa602ca04fea23c88cb5f8907d06f16d6a4fd2e` | `319c098b4523e2b3792001635c81b50630429441b256d820df02ec2e98a19e5f` |
| 5 | 20261115_sprint4_cupping.sql | 3592 | `3c6fd39828c920b76d3167e29362d9cd0529aa63` | `b0b946d8d92348020eac8cef14e2b915886c522bdbd1cac71a6194aed56a3372` |
| 6 | 20261115_sprint5_recipes.sql | 6846 | `e7be710f1afc53dbfa0e6a0fd2f66b4f66dfefe3` | `50e9bcce1821bad03e09dbdef76c94b1121d3aaa2a5044a589676abed58a91b2` |
| 7 | 20261115_sprint6_orders.sql | 5878 | `00e5150ad220b59fbd441327cfdef3aa48d30d8d` | `5d41ec2888c9e3a96fefcf367949cd1613efb496429f4f96b7860eea437b2439` |
| 8 | 20261115_sprint7_suggestions.sql | 601 | `4c0cd2a3f412fdc83dcbde05ff965ce5034b0ead` | `737695bfc5537f9952183ac5252a494fc19db59d63ec7a39095cd925f2f7f17b` |
| 9 | 20261115_studios_members.sql | 75349 | `6b654792585676ff18721273ba4dfe9723366c01` | `ecbe6a6ca21033ffefe556c1003f81220f1ab8dacaaccf2a10414cf981749cdb` |
| 10 | 20261115_supabase_auth_rls.sql | 32277 | `b0fa8634be5964318692d72f6cbc6ead585df802` | `4829586410d04b1a163464caae43b3ca597cf2b6e180e7d92c42bd68fa3bc615` |
| 11 | 20261116_r82_accept_studio_invite.sql | 2834 | `239bd84c9754ff5752fa5103300cc755e012a1e4` | `6ac9eb54ec1c29b9573ac8c9bdac25127a6251a62c50c0e54b6cffcdd31fe4ce` |
| 12 | 20261116_r82_inventory_rpc.sql | 37007 | `e21d94e672ff18cb3a220e474c26c0089d10bb8d` | `ee906ffca875583586fb269cd625a6bee06063ef1fdc5caa1b64e3c035a284fb` |

12/12 现有 M0 本地副本的 Git blob SHA 与本轮 GitHub main 返回值一致，故这些字节可用于当前 main 内容比较；未 clone、未改 Git。见 `evidence/current/github-migration-content-check.json`。

## 二、当前 Staging 17 条历史与仓库逐项映射

“内容一致”指**Staging 历史表保存的 statements**与历史生产同名条目 md5 一致；不表示当前函数/RLS 仍是 M0 状态。版本号是标识，不将其当作有保证的实际执行开始/结束时间。

| 顺序 | 当前 Staging 版本 | 历史生产版本（M0记录） | 名称 | 对应 Git 文件 / 文件名排序位 | 内容差异（当前Staging statements vs 仓库） |
|---|---|---|---|---|---|
| 1 | `20261124100545` | `20261115005939` | sprint1_inventory | 20261114_sprint1_inventory.sql / 1 | 文件内容一致（MD5 `b686778b9f068c72a31ed7a4ec41f130`）；版本前缀不同 |
| 2 | `20261124100554` | `20261115005950` | sprint2_roast | 20261115_sprint2_roast.sql / 3 | 文件内容一致（MD5 `292fbec74a23466ea85bbd8c97b59bb7`）；版本前缀不同 |
| 3 | `20261124100603` | `20261115010000` | sprint3_curves | 20261115_sprint3_curves.sql / 4 | 文件内容一致（MD5 `67abaf6d1385084a51787e63b377391a`）；版本前缀不同 |
| 4 | `20261124100613` | `20261115010012` | sprint4_cupping | 20261115_sprint4_cupping.sql / 5 | 文件内容一致（MD5 `12763629722ae2ff6717f08898149a34`）；版本前缀不同 |
| 5 | `20261124100622` | `20261115010027` | sprint5_recipes | 20261115_sprint5_recipes.sql / 6 | 文件内容一致（MD5 `cd14ad12246d46b3192cb723cd1c194e`）；版本前缀不同 |
| 6 | `20261124100632` | `20261115010041` | sprint6_orders | 20261115_sprint6_orders.sql / 7 | 文件内容一致（MD5 `396afe609f19b62974773cef9f8937c5`）；版本前缀不同 |
| 7 | `20261124100641` | `20261115010051` | sprint7_suggestions | 20261115_sprint7_suggestions.sql / 8 | 文件内容一致（MD5 `da21c4f7eca27f5d9fe25501a2cbde13`）；版本前缀不同 |
| 8 | `20261124100650` | `20261115010214` | supabase_auth_rls | 20261115_supabase_auth_rls.sql / 10 | **内容不一致**：Git文件已改100处 auth.uid() 写法，M0重构为生产原文后与Staging statements逐字节MD5一致。Git原文MD5 `98f867c3…`，历史原文 `89dddaf5…` |
| 9 | `20261124100700` | `20261115010759` | rls_initplan_and_fk_indexes_part1 | 20261115_rls_initplan_and_fk_indexes.sql / 2 | **分段不一致**：仓库单文件的segment chars 0-27342 of file (part 1/3)；本段内容MD5一致（`761387a7c2f98db3b245d8a6be5a0ed7`） |
| 10 | `20261124100710` | `20261115010837` | rls_initplan_and_fk_indexes_part2 | 20261115_rls_initplan_and_fk_indexes.sql / 2 | **分段不一致**：仓库单文件的segment chars 27343-52332 of file (part 2/3)；本段内容MD5一致（`aa1664c4a4a34990cf441f4de01cf62c`） |
| 11 | `20261124100720` | `20261115010852` | rls_initplan_and_fk_indexes_part3 | 20261115_rls_initplan_and_fk_indexes.sql / 2 | **分段不一致**：仓库单文件的segment chars 52333-59218 of file (part 3/3)；本段内容MD5一致（`05d910d120245393760cc8682cb4261c`） |
| 12 | `20261124100730` | `20261115014236` | studios_members_part1 | 20261115_studios_members.sql / 9 | **分段不一致**：仓库单文件的segment chars 0-23561 of file (part 1/4)；本段内容MD5一致（`23c3c099c304dcf481ad7ec52a3d326d`） |
| 13 | `20261124100740` | `20261115014256` | studios_members_part2 | 20261115_studios_members.sql / 9 | **分段不一致**：仓库单文件的segment chars 23561-33792 of file (part 2/4)；本段内容MD5一致（`e1e50d5d1eef9a2daa286c84849ea1f9`） |
| 14 | `20261124100749` | `20261115014358` | studios_members_part3 | 20261115_studios_members.sql / 9 | **分段不一致**：仓库单文件的segment chars 33793-59531 of file (part 3/4)；本段内容MD5一致（`733e8ee8342d523b0abca4bc8d225759`） |
| 15 | `20261124100801` | `20261115014423` | studios_members_part4 | 20261115_studios_members.sql / 9 | **分段不一致**：仓库单文件的segment chars 59532-75314 of file (part 4/4)；本段内容MD5一致（`c93fe40fde456ee4bf72c2625e8a5e0f`） |
| 16 | `20261124100810` | `20261124080607` | r82_accept_studio_invite | 20261116_r82_accept_studio_invite.sql / 11 | 文件内容一致（MD5 `94499a51432e79d75d98b3e5a20c2c18`）；版本前缀不同 |
| 17 | `20261124100819` | `20261124080617` | r82_inventory_rpc | 20261116_r82_inventory_rpc.sql / 12 | 文件内容一致（MD5 `b477abe8bc0cf35aae9f5fc5827f6487`）；版本前缀不同 |

## 三、缺失 / 额外 / 顺序 / 内容的独立判定

| 类别 | 结论 |
|---|---|
| 逻辑迁移缺失 | 按名称映射及切段，17/17 均可对应到12个文件；没有发现逻辑名称缺失。 |
| 版本标识缺失/额外 | 严格按版本ID匹配时，Staging 17个14位版本在仓库文件名前缀中全不存在；仓库使用8位日期前缀，与17个Staging版本全不一致。不能把这种“标识不对齐”说成业务表缺失。 |
| 文件分段额外/缺失 | initplan 为1文件→3历史条目；studios_members 为1文件→4历史条目，多出的5条为拆段而非新业务功能。 |
| 顺序不一致 | 文件名排序把 initplan 排第2，早于其依赖的 sprint2–7 / auth_rls；把 studios_members 排在 auth_rls 前。Staging 历史顺序是 sprint1–7 → auth_rls → initplan 3段 → studios 4段 → r82 2条。 |
| 内容不一致 | auth_rls 的Git原文被改100处；其余16段可直接由文件或文件片段逐字节还原。当前Staging保存的17段statements哈希均与M0生产历史摘要一致。 |
| 无 migration 历史的额外对象 | M0 环境对齐 execute_sql 创建 ensure_rls / rls_auto_enable 并开幂等表RLS，未写历史；后续H1同样用 execute_sql 改函数/策略/grants并增加2函数/2触发器，历史仍17条。 |
| 重复前缀风险 | 仓库多文件同为20261115、另有两个20261116。仅凭静态前缀不能断言 CLI 将怎样重放/报错；本轮未运行 CLI、db push或repair。旧报告“会把12个都重放”是过强推断，不作为本次事实。 |

## 四、不修复声明

本轮没有执行 migration repair、db push、apply_migration、DDL/DML，没有重排/改名任何仓库文件。历史映射建议仍需人工审批。

核对统计：当前Staging 17 条；Git文件 12 个；Staging statements 对 M0 同名历史MD5匹配 17/17。
