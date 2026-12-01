# 三兄弟咖啡 OS 下一步工作计划

- 日期：2026-11-30（Asia/Shanghai）
- 事实校准：2026-12-01（Asia/Shanghai）。只改已过时的事实句。M0 仍是 BLOCKED，默认冻结；H1、B8、P1-A 都没有写成已通过。
- 依据：已作出的产品与技术决定（任务书 V1.2 Part E、ADR-007/008、用户 2026-11-29 对隔离分支 P1-A 的开工指示）。**不提出新的产品方向或新功能。**
- 分工：用户 / ChatGPT 负责产品、UI 与最终拍板；Grok 负责审计、技术计划、开发、测试与文档。
- 总禁令（适用于下面每一项）：不合并 `main`；不以本计划为授权去部署、连接生产、`db push`、写 `schema_migrations`、付费升级、改 middleware、改现有 Web 工作台、开始原生 App 或微信小程序。

状态速览（详细证据见 `DEV-SUMMARY.md`）：M0 仍为 BLOCKED；H1 未完整通过；B8 未全部满足；P1-A 在 PR #5 上尚未达到设计完成；P1-B 未开始；开放文档 PR #2、#4 仍未合并。

---

## 建议顺序

### 1. P1-A 的「加载 / 错误 / 空状态」修复已推到 PR #5，PR 仍未合并

| 项 | 内容 |
|----|------|
| 做什么 | 这些状态机修复已在 `dd533f1b0770d3db0521307fe6019f681afa6b33`（2026-11-30 15:07 Asia/Shanghai，`fix(tablet): 分开加载、失败和空数据`，父提交 `30b6682`）推到 PR #5 分支 `cursor/h1-member-compat-adr007-008-a07e`。GitHub CI（`lint · typecheck · test · build · migration-drift`）于 2026-11-30 15:10 Asia/Shanghai 通过：https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/46371323265 。有 1 条 Actions 对 Node 20 的弃用提醒，不是测试失败。PR #5 仍开着，未合并，base 仍是 `staging/saas-m0-h1`。这不是 P1-A 完成。设计缺口（列表密度、首页炉数展示等）仍待用户接受。已有截图是演示数据，不是 Staging 或真机。 |
| 依赖 | PR #5 现有代码；V1.2 E4/E7 与 `docs/design-system.md` |
| 仍需用户授权 | 状态机修复已经推上该 PR。列表密度、首页「1 炉」的视觉层级、是否改列、是否改 middleware，**仍然必须再请用户 / ChatGPT 拍板**。未接受之前不能写成设计缺口已关闭。 |
| 明确不要做 | 不加新列（`plannedInputGrams` / `operatorName` 即使已解析也不擅自展示）；不开始 P1-B；不改 middleware；不改 AppShell / Web 导航 / `globals.css`；不合并 PR；不把已推送的状态机修复写成「P1-A 已完成」；不把 Playwright 演示夹具当成 Staging 或真机证据。 |

### 2. 在用户 / ChatGPT 接受剩余设计缺口之前，不得把 P1-A 标为完成

| 项 | 内容 |
|----|------|
| 做什么 | 加载、错误、空状态的修复已在 `dd533f1` 推到 PR #5，CI 已通过，PR 仍未合并。对照仍包括：加载/错误/空状态、时区、`lastDataAt`、列表密度、首页炉数展示、以及 E7 中尚未用 Staging/真机证明的项。等用户 / ChatGPT 书面接受后，才能在文档里写「P1-A 设计缺口已关闭」。即便如此，E7 的双设备与真机验收仍可能未做完。这不是现在宣布 P1-A 完成。 |
| 依赖 | 第 1 项的修复与可复查的证据（静态审查 + 实际跑过的测试，并标明跑了什么、没跑什么） |
| 仍需用户授权 | **是。** 是否接受剩余视觉/文案/时间语义，由用户 / ChatGPT 决定。 |
| 明确不要做 | 代理或 Grok 自行宣布 P1-A 完成；用 CI 绿或 vitest 数字代替设计验收。 |

### 3. M0 保持 BLOCKED，除非用户恢复已批准的 Staging 恢复路径

| 项 | 内容 |
|----|------|
| 做什么 | 默认继续冻结。只有在用户明确要求恢复 M0、并沿用已记录的 Staging-only 恢复路径时，才重新做 12 项验收，直到真正通过。 |
| 依赖 | 用户决定是否恢复；已有 `docs/saas/STAGING-EXECUTION-PLAN.md`、`STAGING-BASELINE-REPORT.md`、`STAGING-MIGRATION-HISTORY-MAP.md` 及 11-25 复核报告 |
| 仍需用户授权 | **是（恢复执行时）。** 默认不恢复。 |
| 明确不要做 | 把 M0 写成已通过；对 Production 做任何库操作；付费 S12/PITR；未批准的 `db push` / migration repair / 写 `schema_migrations`；用历史「六项通过」替换完整验收。 |

### 4. H1 剩余：S12、Staging 浏览器、P-05

| 项 | 内容 |
|----|------|
| 做什么 | 补齐 H1 仍缺的部分：S12（若涉及付费则停止并请示）；Staging 浏览器核验；P-05 在 Staging 验证前测试保持 skip。 |
| 依赖 | Staging 身份确认；M0 仍阻塞不自动解除，但既有 H1 收尾可按原任务书在 Staging 范围内继续，前提是不把结果倒灌为 M0 通过 |
| 仍需用户授权 | **S12 控制台操作与任何付费：是。** Staging 浏览器测试若只需只读/已批准的 Staging 凭据，按既有 H1 授权执行，但仍须先确认目标是 Staging。 |
| 明确不要做 | 宣称 H1 已完整通过；在 Staging 验证前取消 P-05 skip 并写成已通过；对生产做 H1 修复。 |

### 5. S6 / P-05 候选 SQL：仅在批准后应用到 Staging

| 项 | 内容 |
|----|------|
| 做什么 | 仓库里已有候选 SQL 与 rollback（在 PR #5，尚未应用到任何远程库）。只有用户明确批准后，才能在 **Staging** 执行，并留下执行前后证据。 |
| 依赖 | 用户批准；目标项目确认为 Staging；rollback 文件可用 |
| 仍需用户授权 | **是。** 未批准不得执行。 |
| 明确不要做 | 未批准就执行；对 Production 执行；执行后把 P-05 skip 直接改成「已通过」而不做 Staging 验证。 |

### 6. P1-B 只能在 P1-A 稳定之后

| 项 | 内容 |
|----|------|
| 做什么 | `/tablet` 专用 manifest 与 Service Worker，且 scope 仅限 `/tablet`，遵守 V1.2 E3（不缓存认证/私有 API/租户数据；不宣称完全离线）。 |
| 依赖 | 第 2 项：P1-A 基础体验被接受且稳定；任务书仍写明 P1-A 原则上还受 B8 约束——B8 未全部满足这一事实必须在开工报告里写明，不得假装已经满足 |
| 仍需用户授权 | **是。** 11-29 的指示不含 P1-B。 |
| 明确不要做 | 现在就开始 P1-B；全站 Service Worker；离线写入；把 PWA PoC 写成 M0/H1/M3 或 B8 已通过。 |

### 7. PR #5 的合并：只合入 `staging/saas-m0-h1`，且必须用户确认

| 项 | 内容 |
|----|------|
| 做什么 | 加载、错误、空状态修复已在 `dd533f1`，CI 已通过，但 PR #5 仍未合并，设计缺口仍待用户接受。在用户确认之前，不要把 PR #5 合入 **`staging/saas-m0-h1`**。 |
| 依赖 | 用户确认；PR 仍以 `staging/saas-m0-h1` 为 base |
| 仍需用户授权 | **是。** |
| 明确不要做 | 合入 `main`；改 PR base；force-push 改写 `main` 或改写 `staging/saas-m0-h1` 历史；合并后当作已部署或已在 Staging 库生效（候选 SQL 仍须单独批准）。 |

### 8. 仍未合并的文档 PR #2、#4

| 项 | 内容 |
|----|------|
| 做什么 | 保持开放，直到用户决定如何处理。PR #2 是 r8.2 审计文档，base 仍是旧的 `main` @ `3ba847f`。PR #4 是统一规格 v1.0，base 是 `docs/store-ops-plan-v3`，其中部分「开放问题」已被后来的 v0.9.0 与 V1.2 更新，合并前需要人工核对时效，避免把过期基线写回现行文档树。本资料包当时建议另开「对 staging、不要合并到 main」的文档 PR，与 #2/#4 分开，以免搅乱它们的 base。该独立文档 PR 即 PR #6，已于 2026-11-30 11:17 合入 `staging/saas-m0-h1`（`49f915b2`），未进 `main`。 |
| 依赖 | 用户决定是否改 base、是否合并、合并到哪条分支 |
| 仍需用户授权 | **是。** |
| 明确不要做 | 擅自合并 #2 或 #4 到 main 或 staging；用过期审计结论覆盖 V1.2。 |

---

## 哪些事在等用户

必须等用户（或用户指定 ChatGPT 拍板）才能往下做的：

- 是否接受 P1-A 剩余设计缺口（列表密度、炉数展示、是否展示已解析但未显示的字段、时区与 `lastDataAt` 语义、是否改 middleware）  
- 是否恢复 M0 验收  
- S12 控制台 / 若需付费  
- 是否在 Staging 应用 S6/P-05 SQL  
- 是否开始 P1-B  
- 是否把 PR #5 合入 `staging/saas-m0-h1`  
- 如何处理仍开放的 PR #2、#4  

2026-11-30 资料包的文档 PR（PR #6）已合入 `staging/saas-m0-h1`，不再列在上面的待确认项里。**不要合入 `main`。**

加载、错误、空状态这些状态机修复已在 `dd533f1` 推到 PR #5，CI 已通过，PR 仍未合并。设计缺口仍待用户接受。不扩列、不改 middleware、不合入 `main`，也不把这件事写成 P1-A 已完成。上一轮设计收口 `30b6682` 仍是历史提交，不是当前 head。

## 本资料包的上传结果

- PR #6 已合入 `staging/saas-m0-h1`，合并提交 `49f915b2cf1c22d79cc85b88e75680b8d5188ef0`（2026-11-30 11:17 Asia/Shanghai）。**不要合并到 main。** 这次没有进入 `main`，也没有把 PR #5 的代码混进来，没有部署。
- 当时的标题是 `docs: 2026-11-30 开发总结、下一步计划与平台资料补档（不要合并到 main）`。
- V1.2 升级历史提交 `2292255c2483efd3da807583955d084d85bd04d9` 是该合并的第一父提交。它不是分支当前 HEAD。原先「从 `2292255` 拉新分支，文档 PR 是否合入 staging 还要用户确认」已经完成，不再是待办。
- 文件对照见同目录 `pack-MANIFEST.md`；排除项见 `pack-EXCLUDE.md`；密钥扫描见 `pack-SECRET-SCAN.md`。
