# 三兄弟咖啡 OS 平台开发总结

- 日期：2026-11-30（Asia/Shanghai）
- 范围：咖啡 OS 平台（`navyhnw-ux/sanxiongdi-coffee`）。不含小红书运营、花艺、内部配方手册。
- 本文性质：根据 GitHub 只读核对（提交、分支、PR、文件树）和本地已有文档整理。2026-11-30 的资料补档已由 PR #6 合入 `staging/saas-m0-h1`（见第 6 节），**未合入 `main`**，没有和 PR #5 的代码混在一次合并里。本文不因上传或后来的事实校准把任何未完成项改成已完成。未部署、未连接 Staging/Production。本次校准没有重跑测试。
- 事实校准：2026-12-01（Asia/Shanghai）。只改正文里已过时的分支 HEAD、资料包是否已入库，以及 PR #5 的 head。M0 仍是 BLOCKED；H1、B8、P1-A 都没有写成已通过。
- 产品方向以已冻结的任务书 V1.2 Part E 为准：Web SaaS + iPad `/tablet` PWA；第一版在线只读；不开发原生 App；不改变现有 Web 工作台。旧的 `p0-ipad-miniprogram` 方案（含写入、店员、新批次、POS 等）已过时，不得当作现行依据。

## 0. 证据分层（阅读本文时请先看这里）

| 标记 | 含义 |
|------|------|
| 已核对（GitHub） | 本次用 GitHub API 读到的提交、分支、PR、文件树 |
| 已有文档 / 静态代码审查 | 引用既有报告或先前对 `30b6682` 的代码审查；本次未再打开全部源码逐行复核 |
| 代理声称、Grok 未独立重跑 | 云端代理在 PR 说明里写的本地 `tsc` / vitest / eslint / build / Playwright |
| 未跑 / 未核实 | 本次或既有记录明确没有执行 |

**不得把下列事项写成已完成或已通过：**

- **M0：仍为 BLOCKED。** 12 项验收未实际全部通过。
- **H1：未完整通过。** 剩余至少包括 S12、Staging 浏览器核验、P-05 测试 skip、S6/P-05 候选 SQL 尚未应用到远程库。
- **B8：未全部满足。** 任务书要求 M0 通过、H1 在 Staging 修通并完成多 Workspace 测试、M3/M3.1 PoC 通过、曲线路径并发评估、以及 `/tablet` 路由回归等。这些不能用「已经在 PR 里写了代码」代替。
- **P1-A：相对设计稿尚未完成。** 见第 5 节静态审查缺口。
- **P1-B：未开始**（无 manifest / Service Worker）。

## 1. 代码和文档现在住在哪里

官方 GitHub `main` / tag `v0.9.0` = `b5e2ad1db8436abaa0eb65be26e764f9a4b953d8`（提交时间 2026-11-24 16:03 Asia/Shanghai；树 `f3e42954069cfb60479c4dd7050e0ef5dbbf66a0`）。隔离文档分支 `staging/saas-m0-h1` 当前 HEAD = `49f915b2cf1c22d79cc85b88e75680b8d5188ef0`（PR #6 合并提交，2026-11-30 11:17 Asia/Shanghai）。V1.2 升级那一笔历史提交仍是 `2292255c2483efd3da807583955d084d85bd04d9`（2026-11-28 01:11 Asia/Shanghai）。`2292255` 不再是该分支的当前 HEAD，也不再作为「从这个 SHA 拉新文档分支」的起点。**不要合并到 main。**

| 内容 | 实际位置（已核对 GitHub） | 说明 |
|------|--------------------------|------|
| v0.9.0 应用代码与当时已入库文档 | `main` / tag `v0.9.0` / 分支 `integration-ui-ai-v1`，均为 `b5e2ad1` | 正式代码基线 |
| SaaS 任务书 V1.2、ADR、Staging 基线与迁移映射等 `docs/saas/*` | 仅在 `staging/saas-m0-h1`（及以其为 base 的 PR #5 头），**不在 main** | 两笔文档提交：`dfa6a3c`（基线/ADR-001～006）、`2292255`（升级 V1.2，ADR-007/008、Part E） |
| H1 应用成员兼容、ADR-008 `/tablet` bareShell、M3 Cookie `active_studio_id`、S6/P-05 候选 SQL（未应用到远程）、P1-A 只读壳 | 开放 PR #5，base 仍是 `staging/saas-m0-h1`，head `cursor/h1-member-compat-adr007-008-a07e` @ `dd533f1b0770d3db0521307fe6019f681afa6b33` | 2026-12-01 核对：仍开放、**未合并**。先前 head `30b6682` 时为 5 个提交、+4126 / −125、39 个文件；当前为 6 个提交、+4344 / −125、39 个文件。多出的一笔是加载、错误、空状态修复。这不是 P1-A 完成，也不是 H1、B8 或 M0 通过。不要改 base、不要合入 main |
| 统一开发规格 v1.0 与只读审计附件 | 开放 PR #4，base `docs/store-ops-plan-v3` @ `67611726`，head `docs/unified-spec-v1` @ `fdc02099` | 未合并；也不在 main / staging |
| 门店方案 v3 / v3.1 / v3.2 / **v3.3（冻结）** | 分支 `docs/store-ops-plan-v3`，并包含在 PR #4 中 | 不在 main / staging |
| r8.2 库存与生产审计文档 | 开放 PR #2，head `fb1f771b`，文件 `docs/r8.2-inventory-production-audit.md` | 文档 PR，未合并到 main；base 仍指向当时的 `main` @ `3ba847f`（现已落后于 `b5e2ad1`） |
| M0 验收复核文档包 | 分支 `cursor/m0-debug-record-2026-11-25-9767` @ `da42a218`，路径 `docs/debug-records/2026-11-25-m0/` | 不在 main / staging / PR #4 / PR #5 |
| 历史 r8.1 UI 规范 PR | PR #1，已于 2026-11-16 15:29 Asia/Shanghai 合并 | 已在 main 历史中 |
| 历史 r8.2 账本回滚 PR | PR #3，GitHub 显示 `merged=true`，关闭于 2026-11-24 16:03 Asia/Shanghai；head `23da9c176a92784b1c2cbb9d68b8a6dedb93653f` | 本次用 `list_commits(main, per_page=100)` 确认 `23da9c` **在当前 main 历史中**（在 `b5e2ad1` 祖先链上）。这是既成历史，不是现在要再合并一次 |

PR #5 的提交（2026-12-01 核对为 6 个；时间已换算为 Asia/Shanghai）。前 5 个是当时推到 `30b6682` 的历史，第 6 个是当前 head：

1. `dabbde79`（2026-11-29 01:43）fix(studio)：成员与邀请的 0 行更新不再报成功  
2. `c89e10da`（2026-11-29 01:43）test(saas)：锁定 ADR-007，并将 `/tablet` 移出 AppShell  
3. `fb2fe9fa`（2026-11-29 10:03）feat(studio)：用 httpOnly Cookie 确定当前工作室；入库但未授权远程执行的 S6/P-05 候选 SQL  
4. `21df0963`（2026-11-29 17:50）feat(tablet)：在线只读焙烘师跟随壳  
5. `30b6682e`（2026-11-29 22:30）fix(tablet)：按设计规范收紧只读面板（仅 5 个 tablet 文件，属设计收口提交）
6. `dd533f1b`（2026-11-30 15:07）fix(tablet)：分开加载、失败和空数据。父提交是 `30b6682`。加载、错误、空状态的修复在这一笔；PR 仍未合并。这不是 P1-A 完成

先前用户确认过的 Vercel 上传对应 `e44710d`（v0.9.0 的父提交），那是 **beta 部署，不是 GitHub main**。本包未重查该部署是否仍在线。

## 2. 时间线（约 2026-11-15 仓库创建至 2026-11-30）

时间均为 Asia/Shanghai。仓库 GitHub `created_at` 为 2026-11-15 14:27；`list_commits(main)` 里还有更早的本地初始化提交（最早可见 `d6ad03dd`「Initialize project」，作者时间 2026-11-07 19:18），那是导入历史，不是本次「这段时间」的起点。

| 时间 | 事件 | 证据 |
|------|------|------|
| 11-15 14:27 | 私有仓库 `navyhnw-ux/sanxiongdi-coffee` 在 GitHub 创建 | GitHub 仓库元数据 |
| 11-16 15:29 | PR #1（r8.1 新 UI、经营工作台等）合并进 main | `get_pull_request` #1，`merged_at` |
| 11-16 15:41 | PR #2（r8.2 审计文档）打开，至今未合并 | `get_pull_request` #2 |
| 11-16 16:01 | PR #3（r8.2 账本回滚与事务内幂等）打开；提交 `23da9c` 随后进入后来成为 v0.9.0 的 main 历史 | 提交在 main 祖先中已核对 |
| 11-16 起至 11-18 | r8.2 后续段、UI V1、再整合 AI V1.2 与 UI V2 P0，形成 `e44710d`（本地模式顶栏改为「离线台账」） | main 历史；整合说明已由 PR #6 写入 staging 的 `docs/deliveries/integration-ui-ai/integration-notes.md`，未进 main |
| 11-18 | 门店方案迭代至 v3.3 冻结；AI V1.1/V1.2 评审文档落在本地 `reviews/`；v3.3 已上 `docs/store-ops-plan-v3` 分支 | 本地与 PR #4 / 该分支 SHA 一致（v3.3 blob `111ba476`） |
| 11-23 22:47 | PR #4（统一开发规格 v1.0 与审计附件）打开，至今未合并 | `get_pull_request` #4 |
| 11-24 16:03 | `chore(release): v0.9.0` 成为 official main / tag | `b5e2ad1` |
| 11-24 16:06 左右 | 本地 `release-v0.9.0/RELEASE.md` **记载**两条 `r82_*` 迁移「已应用」，并提到一次 Vercel beta `dpl_xE872cMry1at7YbZpdDfFBpE3yd8` READY | **见第 7 节：本包未向远程库复核；不得据此把「生产已应用 r8.2 迁移」写成已核实事实** |
| 11-24 | 成员 vs 工作室只读审计；H1 Staging 安全演练文档（S12 仍阻塞等） | 整理本文时 main/staging 上还没有这些文件。PR #6 已把对应补档写入 staging，仍不在 main |
| 11-25 | M0 人工复核：结论仍为 BLOCKED；部分报告已在 `cursor/m0-debug-record-2026-11-25-9767` | 本地报告与该分支部分文件 SHA 一致、部分不一致，见清单 |
| 11-26 | iPad P0 只读审计（当时仓库尚无 `/tablet`）；任务书升为 V1.2（ADR-007/008、Part E）写入 `staging/saas-m0-h1` | 审计在本地；V1.2 在 staging @ `2292255`（推送时间为 11-28 01:11） |
| 11-29 17:43 | 用户要求开始做 iPad；22:22 要求继续按设计文件开发 | 这只授权在**隔离 PR 分支**上做 P1-A，不授权合并、不授权 P1-B、不改 middleware、不改 Web 工作台、不 `db push`、不把 M0/H1/B8 写成已通过 |
| 11-29 01:44～22:30 | PR #5 打开并推到 `30b6682` | GitHub PR #5。这是当时的 head，不是现在的 head |
| 11-29 22:33 | 既有记录：GitHub CI 在 `30b6682` 成功；当时 1 条 annotation 未读 | 这是 `30b6682` 的历史记录。当前 head 的 CI 见 11-30 15:10 一行 |
| 11-30 10:59 | 用户要求把全套平台资料、开发总结和下一步计划更新到 GitHub。范围只限对 `staging/saas-m0-h1` 的独立文档 PR，不合入 `main` | 见第 6 节 |
| 11-30 11:17 | PR #6 已合入 `staging/saas-m0-h1`，合并提交 `49f915b2`。只新增 27 个文档，未改当时已有文件，未进 main，未把 PR #5 代码混进来 | 2026-12-01 复核 branch HEAD |
| 11-30 15:07 | PR #5 head 从 `30b6682` 推到 `dd533f1`：分开加载、失败和空数据 | GitHub PR #5 commits。不是 P1-A 完成 |
| 11-30 15:10 | GitHub CI 在 `dd533f1` 通过：`lint · typecheck · test · build · migration-drift`。1 条 annotation 是 Actions 对 Node 20 的弃用提醒，不是测试失败 | https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/46371323265 |

## 3. 各阶段事实状态（明确未完成）

### 3.1 M0 — BLOCKED

Staging 基线、迁移历史映射和部分证据已作为**文档**留在 `staging/saas-m0-h1` 的 `docs/saas/` 与 `evidence/staging/`。这不等于 M0 验收通过。

2026-11-25 人工复核报告（本地 `m0-review-20261125/M0-COMPLETION-REPORT.md`，结论原文）：**「M0 = BLOCKED（完整验收证据不足，非认定环境/恢复全部失败）。」** 历史上「六项全部通过」不得再当结论。恢复路径若恢复执行，必须走已记录的、只针对 Staging 的批准步骤；来源只能是 Staging，不得对 Production 操作。在 12 项验收真正通过之前，M0 保持 BLOCKED。禁止付费 S12/PITR。在另行批准之前，不做 migration repair、不写 `schema_migrations`、不 `db push`。

### 3.2 H1 — 部分工作在 PR #5，未完整通过

已在 PR #5 代码中（未合并进 `staging/saas-m0-h1` 本身）：成员 PATCH / 邀请撤销在 0 行更新时不再报成功；manager 不能改 owner 行或授予 owner；接受邀请回传 RPC 实际角色；`staff` 被拒绝。这些是应用层合同对齐，**不是** H1 整单验收通过。

仍未完成或未跑（既有状态，本次未重跑）：

- S12（泄露密码保护等控制台项）未完成  
- Staging 浏览器核验未跑  
- P-05 测试继续 skip，尚未 Staging 验证  
- S6 / P-05 候选 SQL 只在仓库里，**未应用到任何远程数据库**  
- Staging 双设备、远程迁移未跑  

H1 文档（`REPORT.md`、矩阵、CLOUD-INTEGRATION 等）已由 PR #6 写入 `staging/saas-m0-h1` 的 `docs/h1/`，仍不在 main。

### 3.3 M3 Cookie — 在 PR #5，未单独验收为「M3/M3.1 已通过」

当前 Workspace 改为 httpOnly Cookie `active_studio_id`，并有 `POST /api/studio/active`。每次按该工作室的 `studio_members` 复核角色；没有有效上下文时 fail-closed。这是 PR 中的实现说明，**不能替代 B8 要求的 M3/M3.1 PoC 通过**。

### 3.4 P1-A — 在 PR #5，相对设计未完成

用户 11-29 的指示授权在隔离分支继续按设计做 P1-A，不构成 B8 通过，也不构成 P1-A 验收完成。P1-B 未开始。未改 AppShell、Web 导航、`globals.css`、middleware（除 ADR-008 已批准的 bareShell 最小范围已在 PR 中）。未登录会到 `/login?next=/tablet`；已登录用户再打开 `/login` 仍会被现有 middleware 送到 `/` 并丢掉 `next`——此项**未经批准不得改 middleware**。

2026-11-30 15:07 的 `dd533f1` 把加载、错误、空状态修复推到了 PR #5。PR 仍未合并。这不是 P1-A 完成，也不是 B8、H1 或 M0 通过。列表密度、首页炉数展示等剩余设计缺口，只有用户接受后才能写成已关闭。已有截图是演示数据，不是 Staging 或真机。

### 3.5 测试与 CI（不得升级措辞）

| 项目 | 状态 | 标记 |
|------|------|------|
| 代理在 PR #5 说明中声称：`tsc --noEmit` 0、vitest 71 文件 305 passed、1 skipped（P-05）、eslint 0、`npm run build` 0、本地 Playwright（演示数据夹具） | 仅代理记录 | **Grok 未独立重跑** |
| GitHub CI @ `30b6682` 成功，时间 2026-11-29 22:33 Asia/Shanghai；当时 1 条 annotation 未读 | 当时的已核对状态 | 历史记录，不是当前 head |
| GitHub CI @ `dd533f1`：`lint · typecheck · test · build · migration-drift` 成功，完成于 2026-11-30 15:10 Asia/Shanghai。1 条 annotation 是 Actions 对 Node 20 的弃用提醒（`actions/checkout@v4`、`actions/setup-node@v4` 仍指向 Node 20，运行器改用 Node 24），不是测试失败。链接 https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/46371323265 | 2026-12-01 GitHub API | 已核对（GitHub）。这不是 P1-A、H1、B8 或 M0 通过 |
| Staging 双设备、远程迁移、S12 | 未跑 | 未跑 |

## 4. 产品与文档基线（已有，不要另起一套）

- **现行任务书：** `docs/saas/STAGING-EXECUTION-PLAN.md` V1.2（staging @ `fbb312df`，与本地 integration/repo 及 V1.2 附件 SHA 一致）。配套 `ARCHITECTURE-DECISIONS.md`、`PENDING-DECISIONS.md`。  
- **UI 规范：** `docs/design-system.md`、根目录 `DESIGN.md` 已在 main 与 staging，SHA 一致。  
- **门店 v3.3：** 冻结于 2026-11-18，在 `docs/store-ops-plan-v3` / PR #4；未进入 v0.9.0 代码。P2 缺口，不改变「先 P1 只读跟随」的顺序。  
- **统一规格 v1.0：** 只在 PR #4，未合并。其中部分开放问题（发布基线、迁移执行时机等）后来已被 v0.9.0 与 V1.2 部分取代，合并前需要人工对一下时效，不能原样当「今天的唯一规格」。

## 5. P1-A 静态审查缺口（不得当作已修完）

以下来自先前对 `30b6682` 的**静态代码审查**，不是 Staging 或真机结果。其中加载、错误、空状态的修复已在 2026-11-30 推到 `dd533f1`，但尚未作为「用户已接受、设计缺口已关闭」。列表密度、首页「1 炉」展示等剩余设计缺口，只有用户接受后才能写成已关闭。已有截图是演示数据，不是 Staging 或真机。下面各条保留为当时的审查记录，不删。

- 批次详情第一次加载时，骨架与「没有可信曲线」「没有事件」以及工具栏「这条批次没有曲线」会同时出现，读请求还没结束。  
- 批次读取失败时，这些空状态仍会显示。  
- 曲线 API 失败时，看起来像「没有曲线」。  
- 库存没有 loading 标志，第一次成功读取之前会显示「没有生豆」「没有熟豆」。  
- `formatTabletTime` 未使用 `timeZone: Asia/Shanghai`。  
- `lastDataAt` 用的是批次 `updatedAt`，不是电脑端推送时间。  
- 已登录用户访问 `/login` 会丢掉 `next=/tablet`（见上；改 middleware 须另批）。  
- 列表仍比设计的密表稀疏；`plannedInputGrams` / `operatorName` 已解析但未展示——**不要擅自加列**。  
- 首页「1 炉」仍是较大的 `MetricBlock`。  

本地 Playwright 截图在 `/workspace/threebro/tablet-p1a-ds/`，标注为演示数据，时间为代理虚拟机 UTC。本包不上传这些截图，也不引用 `/opt/cursor` 路径。

## 6. 本包如何进入 GitHub

用户 2026-11-30 10:59（Asia/Shanghai）要求把全套资料、开发总结和下一步计划更新到 GitHub。这件事已经做完，事实如下：

- PR #6 已合入 `staging/saas-m0-h1`，合并提交 `49f915b2cf1c22d79cc85b88e75680b8d5188ef0`（2026-11-30 11:17 Asia/Shanghai）。第一父提交是 V1.2 升级历史提交 `2292255c2483efd3da807583955d084d85bd04d9`。`2292255` 不是该分支的当前 HEAD。
- 这次合并只新增 27 个文档，没有修改当时已有的文件，**没有合入 `main`**，没有把 PR #5 的代码混进来，没有部署。
- 整理当时写过「从 `2292255` 拉新文档分支，对 `staging/saas-m0-h1` 开 PR，标题写明不要合并到 main」。那是上传前的步骤，已经执行并合入。不要再把 `2292255` 写成分支当前 HEAD，也不要从那个 SHA 当作今天的文档分支起点。
- 仍然 **不要合并到 main**。不 force-push，不改写 `staging/saas-m0-h1` 的已有历史，不改 PR #5 的代码分支。
- PR #5 若合并，也只能在用户确认后合入 `staging/saas-m0-h1`，不要合入 `main`。
- 已在 `main`、当时的 `staging/saas-m0-h1`、PR #2、PR #4、PR #5，或 `cursor/m0-debug-record-2026-11-25-9767` 上的文件，PR #6 没有重复覆盖。这些文件已经在 GitHub 上，只是不都在 `main`。
- 补档清单位于同目录 `pack-MANIFEST.md`；排除项见 `pack-EXCLUDE.md`；密钥扫描见 `pack-SECRET-SCAN.md`。

## 7. 未核实或存在记载冲突、必须保留的存疑点

1. **r8.2 迁移是否已应用到生产：** 既有工作状态写明「r8.2 迁移未应用到生产」。本地 `RELEASE.md` 则记载 2026-11-24 16:06 CST 应用了 `r82_accept_studio_invite`、`r82_inventory_rpc`，并点名一次 Vercel beta。本包**没有**查询远程 `schema_migrations`，因此不采信任一方向为已核实事实；只并列记录，并继续遵守「不对生产做迁移 / 不把该记载升级为已通过」。成员审计文档里也有「r82 两个迁移在 2026-11-24 执行」的句子，同样未经本次远程复核。  
2. **GitHub Actions：** `30b6682` 在 2026-11-29 22:33 的既有记录是 CI 成功、1 条 annotation 当时未读。2026-12-01 核对当前 head `dd533f1`：https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/46371323265 于 2026-11-30 15:10 Asia/Shanghai 完成，结论成功；检查名是 `lint · typecheck · test · build · migration-drift`；仅有的 1 条 annotation 是 Node.js 20 弃用提醒，不是测试失败。这不表示 P1-A、H1、B8 或 M0 通过。  
3. **本地测试计数：** 代理声称 71 文件 / 305 passed / 1 skipped；Grok 未独立重跑。  
4. **M0 复核报告的本地副本与 `cursor/m0-debug-record-2026-11-25-9767`：** 若干文件 SHA 一致（如 `ENVIRONMENT.md`、`MIGRATIONS.md`），若干不一致（本地 `M0-COMPLETION-REPORT.md` 13209 字节 / SHA `4080c9f8`，该分支为 16440 字节 / SHA `e09d594f`；`README.md`、`RESTORE-REVIEW.md` 亦不同）。本包不拿可能较旧的本地副本去覆盖 GitHub 上已有版本。  
5. **本地 `saas-architecture/docs/saas/ARCHITECTURE-DECISIONS.md`（18987 字节）比 staging 上的版本（30505 字节，SHA `b22bc9a9`）旧。** 不得用本地旧稿覆盖 GitHub 较新稿。  
6. 项目 ref 已出现在既有非密钥文档中；本文不展开连接串。本包新写的两份文档刻意不扩散具体项目 ref。

## 8. 一句话收口

这段时间已经有了 v0.9.0 正式代码基线、隔离分支上的 SaaS/Staging 任务书 V1.2（`staging/saas-m0-h1` 当前 HEAD 是 PR #6 的 `49f915b2`，不是 `2292255`），以及 PR #5 里尚未合并的 H1 部分修复、工作室 Cookie 和未完成的 P1-A 只读壳（当前 head `dd533f1`；加载、错误、空状态修复已推上，设计缺口未关闭）。M0 仍阻塞，H1 未完整通过，B8 未全部满足，P1-A 相对设计未完成，P1-B 未开始。下一步只做已经决定、且仍缺的技术工作，见同目录 `NEXT-PLAN.md`。
