# 三兄弟咖啡 OS — M0 人工验收报告

**最终结论：M0 = BLOCKED（完整验收证据不足，非认定环境/恢复全部失败）。等待人工重验。**

## 归档修订（2026-11-25，北京时间；只改文档）

这次修订没有重跑 M0 或 H1，没有恢复、登录或写入，没有访问 Supabase，没有改数据库。下文里的「本轮」仍指当天上午的只读复核，不是这次修订。

| 这次解决了 | 仍不能补足 |
|---|---|
| 最终 `MANIFEST.json` 与 `SHA256SUMS` 只覆盖目录里实际有的文件。两份带 `download_url` token 的目录证据已从校验记录移除，说明只留路径和原因（`EXCLUSIONS.json`） | 被排除的那两份 GitHub 目录原文仍不在仓库里，不能靠清单把它们变回证据 |
| 写明了清单自引用约定，避免循环校验 | 不产生新的远程证据 |
| 创建时间差异已按证据来源拆开，见 `STAGING-CREATED-AT-REVIEW.md` | 矛盾 **未解决**，没有新的 `create_project` 时钟 |
| 恢复边界、迁移整改方案、Next.js 环境变量核验方案已写成文档 | 三份都 **尚未执行**。23/23、17 条历史、样例变量名都不能关掉对应缺口 |
| 目录内文件数改为按最终文件枚举，见下方数字 | 历史输入 zip 不是本次安全交付 |

历史输入 zip（收到的 `m0-review-20261125.zip`）SHA-256 是 `57dc4da2fce311ef86ba736acc45d1068ccc3076db5589c5c606cd31c7b190fc`。它有 136 个成员；其中的 `SHA256SUMS` 当时是 135 行，并且包含后来排除的两份文件。**这个 hash 只标记历史输入，不是本次安全交付版本。**

最终交付（由目录枚举，不是沿用 136/135）：

- 内容文件 140 个（不含 `FILE-TREE.txt`、`MANIFEST.json`、`SHA256SUMS`）
- `FILE-TREE.txt` 列出这 140 个路径和字节数
- `MANIFEST.json` 列出 141 个文件（含树清单，不含自身和 `SHA256SUMS`）
- `SHA256SUMS` 142 行（含 `MANIFEST.json`，不含自身）
- 本目录文件合计 143 个

`docs/debug-records/README.md` 在本目录之外，不计入上面的数字。

- 复核日期：2026-11-25，北京时间（UTC+8）。远端当前状态采集约09:06–09:10；以原始只读结果中的时间为准。
- 用户任务：只核对、交付 M0 实际成果；不重跑 H1，不补执行恢复/写入测试。
- 执行边界：历史任务书 `/workspace/threebro/m0/brief.md`，交付副本在 `evidence/historical-m0/brief.md`。
- 本轮远端写入：**0**。仅调用 Staging 只读 API/SELECT 和 GitHub main 读取工具；完全未访问生产项目（包括未向生产发SELECT），未启动数据库或恢复，未改Git/提交/push/PR/合并/部署。
- 历史 M0 报告的“6项全部通过”不作为本次结论。其原件保留供追溯，过强断言由本报告纠正。

## 0. 阅读方式 / 来源类型

| 标记 | 含义 |
|---|---|
| 已执行·本轮只读 | 本轮实际读取Staging/GitHub，或本地读取、哈希、比较现存文件；不是新测试/恢复 |
| 已执行·历史M0 | M0 当时留下的原始结果/文件，注明能支持的范围；不等于本轮重新执行 |
| 静态审查 | 文件/SQL/代码引用分析，不证明运行时或已部署配置 |
| 推测 | 没有足够证据的解释，不能用于验收 |
| 未执行 / 未取得 | 本轮未做，或原始证据缺失；不填造结果 |

H1 已在 M0 后另行授权执行。**本报告不以 H1 的修复、回滚或测试结果给 M0 加分**；当前H1对象只用于解释“现在看到的数据库为什么不同于M0快照”。

## 1. Staging 环境

### 1.1 身份、创建时间、区域、版本

| 项目 | 当前Staging（已执行·本轮只读） | Production（仅历史M0快照） |
|---|---|---|
| 项目名称 | threebro-coffee-staging | navyhnw-ux's Project |
| 项目ID / Ref | **dcxnzyylpzjnalqdpwpt** | ehtorkecueqatwympgsy（本轮不连接） |
| 创建时间（API字段） | **2026-11-24 16:45:39.792072 北京时间（UTC+8）** | 本轮不查 |
| 组织ID | ywezbtyckylcpsphtswy | 同组织（历史记录） |
| 区域 | ap-southeast-1（新加坡） | ap-southeast-1 |
| 数据库版本 | 17.12.0.000 / PostgreSQL17.12 | 17.11.0.019 |
| 状态 | ACTIVE_HEALTHY | 当前未核验 |
| URL（正文脱敏） | `https://dcxn…pwpt.supabase.co` | `https://ehto…pgsy.supabase.co` |
| 套餐/备份能力 | M0历史记录Free、创建前get_cost=每月$0；本轮未重新查套餐/PITR | M0历史记录Free、无PITR |

证据：`evidence/current/staging-project.json` 及原始返回。API原字段是带时区时间，已换算为北京时间。它早于当时本地18点左右的创建操作叙述。文档修订把 API 字段、命令叙述、文件 mtime 和后补日志分开，见 `STAGING-CREATED-AT-REVIEW.md`。**该时间矛盾仍未解决**；不把操作叙述或文件 mtime 改称创建时间，也不猜缓存或其他原因。

### 1.2 隔离与写入去向：可确认到什么程度

| 检查 | 能支持的事实 | 不能据此保证 |
|---|---|---|
| 独立项目 | 两个ref不同、Staging当前身份明确，历史恢复为box独立本地库 | 同组织不等于运维权限隔离、物理主机隔离或全部凭据轮换 |
| M0迁移写目标 | 历史 apply.log 及SQL证据指向 dcxn…pwpt；当前历史有同名17条，内容hash匹配 | apply.log有迁移执行完后批量补记的性质，不是每条调用前实时审计；缺供应商完整操作审计导出 |
| M0合成测试写入 | 留存脚本/执行记录限定Staging；本地恢复写入本地PG，不是生产 | 不能绝对证明“所有时间、所有其他操作者从未写生产”；本报告只覆盖可追溯M0动作 |
| 登录冒烟 | M0登录日志URL是Staging，8个合成账号登录成功（历史结果） | 不是Next.js Web部署回归，也不证明部署变量正确 |
| 密钥 | 本次交付不含任何实际密钥/密码/JWT；原备份含hash故不公开 | 未读真实进程/部署环境，不能保证实际环境无错误变量 |
| 本轮调用 | Staging只读、GitHub读取；生产0次调用、远端0次写入 | 不借此为过去不完整日志作绝对“无生产写入”保证 |

**可审计结论**：在已留存M0记录范围内，远程测试写目标均为Staging，恢复写目标为box本地；没有发现M0测试写入生产的记录。这个有范围限定的结论，不能升级成独立供应商审计证明。明细见 `READ-ONLY-CALLS.md` 与历史日志。

### 1.3 合成数据模型的边界

[已执行·历史M0] A/B 各有一个命名工作室及 owner/manager/roaster/viewer，**“Tenant A/B”仅是测试标签，没有 tenants 表**（多租户结构不在M0执行范围）。staff 不在既有CHECK允许值中，未新建、未覆盖。既有注册trigger额外给6个非owner测试账号各建了一个空工作室，故共8个studios、14个studio_members，不是8个独立测试租户。

## 2. 原始备份、Manifest与恢复

详版见 **`RESTORE-REVIEW.md`**，本节给验收摘要：

| 要求 | 结果 / 证据 |
|---|---|
| 原始备份 | 存在、原件未改：`/workspace/threebro/m0/backup/staging-20261124-181427.tar`，286,720字节 |
| 原件SHA-256 | `846113be23e27944a14dce285d89866a8485deebc3b481170d87b8c16586cf21`（本轮重算） |
| 原Manifest | 原备份目录 MANIFEST.sha256，24文件，本轮逐项24/24匹配；见 evidence/original-manifest-verification.json |
| 原件是否可公开打包 | **否**，含8条合成账号bcrypt密码哈希。只保留本地路径与hash；不向日志/报告展示认证材料 |
| 交付脱敏副本 | backup-redacted/staging-20261124-181427.REDACTED.tar；删除8个encrypted_password字段，独立Manifest与SHA；不是原始备份，不能冒充原件 |
| 备份方式 | MCP逻辑行导出 + 17段迁移重放SQL + 1段环境对齐SQL；**不是pg_dump/PITR** |
| 恢复目标 | 历史box本地空PostgreSQL17.12，最小Supabase兼容桩；不是完整Supabase项目 |
| 精确恢复开始/结束 | **缺失**。能提供服务器启动18:14:54.195、就绪18:14:54.203、关闭18:15:31.423（均2026-11-24，北京时间）；不能把生命周期冒充恢复命令起止 |
| 留存结果复算 | source_counts vs restored_counts 23/23键值相同，本轮只比文件，不重跑 |
| 数据内容证据 | 历史row_content_check.txt报告8张非空表JSON内容一致；无完整恢复后行快照供本轮独立复算 |
| 未覆盖项 | 完整Auth/Storage/Realtime服务、全量grants/角色、0行表逐表校验、关闭复制触发器后的独立关系校验等 |
| 失败及修复链 | 部分只在M0执行对话，未留独立原始错误stdout；详版逐条列出，不引入H1回滚故障 |

**判定**：有限范围的本地逻辑恢复有成功证据；用户本次所要求的“精确计时+原始失败链+完整结构/授权/数据一致性”的材料不完整。不是把缺失项写成通过，也不在本轮擅自补做恢复。

## 3. Migration核对

**完整17行映射、12文件清单与hash在 `MIGRATIONS.md`**。

- [已执行·本轮只读] 当前Staging历史17条；当前GitHub main仍b5e2ad1、tree f3e4295，仓库迁移12文件。现有M0副本12/12的Git blob SHA与本轮GitHub返回值一致。
- [已执行·本轮比较] Staging历史statements的17个MD5均与M0历史生产同名记录一致；**本轮没有查询生产当前条数**。生产“17不是19”只作为M0历史定论。
- [静态审查] 两个仓库文件分别拆为3段、4段，解释了12→17；auth_rls文件在Git里有100处文本变化，M0执行使用还原的生产原文。
- [静态审查] 文件名排序错误：initplan会排第2；studios_members先于auth_rls。8位日期前缀还存在重复，与线上14位唯一版本不一致。未运行CLI，不推断具体先报哪种错误。
- [已执行·历史M0] 环境对齐 `ensure_rls / rls_auto_enable` 通过execute_sql执行，没有迁移历史。
- [已执行·本轮只读] 当前已出现2个H1 guard、31个public/private函数，M0原为29；accept_studio_invite当前定义MD5 `26c3c44e…`，M0快照为`b56807a3…`。**当前历史仍17条不代表schema仍是M0基线**。没有把这些H1更改纳入M0“额外已完成项”。
- 缺失/额外判定必须分开：逻辑名称无发现缺失；按精确版本ID则仓库与Staging全不对齐；未入历史的环境/H1对象另列，不能混为“新迁移”。
- **本轮未修复**任何版本、文件、历史、schema_migrations。

## 4. 环境变量

完整名称与前后端引用见 **`ENVIRONMENT.md`**。

[静态审查] Next.js云连接名为 NEXT_PUBLIC_SUPABASE_URL、NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY（回退NEXT_PUBLIC_SUPABASE_ANON_KEY）；浏览器与SSR共用这组可公开参数。service_role两个名称只用于拒绝配置检查。所查连接文件与样例没有硬编码生产ref。

[已执行·本轮只读] 本地现有仓库仅发现 `.env.example` 文件名，未读取进程环境值。**这不是已部署Staging变量配置清单**。M0脚本固定URL/私有文件连接方式不能代替Next.js部署配置证据。

[未取得] 实际Staging部署变量名/保存状态/运行时URL归属证据。不能声称“运行时绝无Production URL/错误连接”。此次没有访问Vercel或做部署，保留缺口等待人工决定。

## 5. M0验收矩阵（重新按本次完整要求判定）

| 项 | 判定 | 依据 |
|---|---|---|
| 最终交付清单与目录一致 | 文档修订已完成 | 最终 MANIFEST/SHA256SUMS；两份 token 文件不再列入。这不补回被排除的原文 |
| 独立Staging身份可复核 | 已证实；创建时间 **未解决** | API 字段与叙述仍不一致，见创建时间复核 |
| 所审M0远程测试写入去向 | 历史记录支持Staging，完整审计证明未取得 | 历史脚本/日志；非供应商audit |
| 登录 | 历史Auth API冒烟有结果；未重测 | M0 login_test.log，不使用H1 |
| 原备份与Manifest存在 | 已证实；原件含 bcrypt，不能公开交付 | 只保留本地路径与文件 SHA，不公开哈希内容 |
| 恢复 | 有限结果相符；完整验收 **BLOCKED** | 23/23 不能代替全表结构、权限和服务；缺时间与错误原始链 |
| migration差异清单 | 只读核对已有；整改方案未执行 | `MIGRATION-REMEDIATION-PLAN.md`。17 条历史不表示 schema 未变 |
| 运行时环境变量隔离 | **BLOCKED**；核验方案尚未执行 | 已部署 Staging 是否存在仍 **未取得** |
| 逐批前备份及实时执行审计 | **未充分证明** | M0有空库查询叙述和最终备份；缺每个批次前备份独立证据，apply.log是事后补记 |
| 无生产写入 | 上午复核记录为 0 次生产调用；历史未发现，非无限范围保证 | 这次文档修订没有新的数据库调用 |
| M0整体 | **BLOCKED**，等待人工重验 | 清单修订不替代缺失证据；不用历史“六项通过”，也不用 H1 |

## 6. 风险、未完成项与人工决策

1. **备份能力与证据**：是否接受“有限逻辑恢复+兼容桩”的范围，还是另行授权一次具有逐命令时间/退出码、完整grants、0行表与关系校验的演练。此次没有新执行。
2. **运行环境**：M0未建Next.js独立Staging部署变量证据。人工决定M0门槛是否只需数据库/脚本环境；若需Web环境，应另授权受控配置检查/准备，不能默认通过。
3. **原件交付**：含bcrypt原件不能公开附件传输。人工可在box受控本地查看；本次交付明确标识的脱敏版与原件hash，不把其当等价Auth备份。
4. **迁移历史**：17↔12 映射和整改方案已写入文档；Q2/Q3/Q4 仍未批准。方案未改任何迁移文件。当前 17 条不能当成 schema 未变，H1 与 `ensure_rls` 另列。
5. **时间与日志完整性**：创建时间差异仍未解决；恢复命令起止和初始失败 stdout 仍然缺失，无法事后补造。
6. **多租户/角色与并发风险**：M0没有新tenant层，也没有修安全漏洞/并发库存风险；staff未覆盖、注册额外空工作室行为保留。不得把M0当SaaS安全验收。
7. **后续截图仅作补充**：父会话2026-11-25截图解释指两项目泄露保护DISABLED、Email页提示Pro以上。执行器没有可打包的原图副本；Email图缺项目头，不能单独绑定ref。详见SCREENSHOTS-STATUS.md。不是M0时点证据、不把S12当M0已完成。

### M0是否满足进入H1的条件？

历史上存在独立数据库、可追溯逻辑备份、有限恢复比较与迁移映射这些技术前提；**按本次完整人工验收要求，尚不能无保留证明M0全部门槛满足，因此保持BLOCKED，交人工裁决**。这不抹去用户后来另行授权H1的事实，也不把H1结果倒灌为M0证据。本轮没有继续H1或进入任何下一阶段。

## 7. 交付文件

- 本报告：M0-COMPLETION-REPORT.md
- 迁移核对：MIGRATIONS.md；整改方案（未执行）：MIGRATION-REMEDIATION-PLAN.md
- 环境核对：ENVIRONMENT.md；核验方案（未执行）：STAGING-ENV-VERIFICATION-PLAN.md
- 创建时间：STAGING-CREATED-AT-REVIEW.md（结论未解决）
- 备份/恢复：RESTORE-REVIEW.md
- 截图缺口：SCREENSHOTS-STATUS.md
- 调用边界：READ-ONLY-CALLS.md
- 排除说明：EXCLUSIONS.json（只有路径和原因）
- 树与校验：FILE-TREE.txt、MANIFEST.json、SHA256SUMS、verify-archive.py、CHECKSUM-RUN.log。`MANIFEST.json` 不含自身和 `SHA256SUMS`；`SHA256SUMS` 含 `MANIFEST.json` 但不含自身。校验日志在清单生成前写入，清单生成后再对包含该日志的目录执行一次校验
- 历史验收 zip 身份：HISTORICAL-ZIP-IDENTITY.md。它不是历史输入 zip，本报告不提供该文件的下载链接
- 原始/历史证据：evidence/historical-m0/（历史报告不代表本次背书）、evidence/current/（上午只读材料；不含已排除的两份目录文件）
- 原件安全扫描与Manifest复核：evidence/original-backup-safety-scan.json、original-manifest-verification.json
- 脱敏副本：backup-redacted/（不是原件，独立校验）

**本次安全交付的文件 SHA 以本目录最终 SHA256SUMS 为准。** 历史输入 zip 的 SHA 只作历史标记。清单不含已排除文件，也不校验 `SHA256SUMS` 自身。没有密钥/密码/JWT；不捆绑 private、PG 数据目录、H1 测试包或原含 hash 备份。
