# 集成记录：UI V2 P0 × AI V1.2（本地）

日期：2026-11-18（北京时间）。仅本机 box 本地 git；未 push、未开 PR、未部署、未连接或写入线上 Supabase、未执行任何迁移，未使用远端凭据（环境中无 SUPABASE/VERCEL 变量，全程本地 SQLite 模式）。

## 输入
| 线 | bundle | SHA256 | verify |
|---|---|---|---|
| UI V2 P0 `cursor/ui-efficiency-v2-p0` 00e6aed | sanxiongdi-coffee-ui-v2-p0-final-00e6aed.bundle | 3a50c35d…8ac1 | okay，完整历史 |
| AI V1.2 `cursor/ai-analysis-v12-6c81` 2dceacf（包内仅 HEAD ref，本地按此名建分支） | sanxiongdi-coffee-ai-v12-final-2dceacf.bundle | be2df7c3…5ec9 | okay，完整历史 |

## 祖先与差异
- 共同祖先：3ba847f（r8.1 / main）。dbfb768（ui-v1-phase1）是 AI 线祖先。
- UI 线独有 4 提交（84 文件，+5303/−891）。
- AI 线独有 29 提交（208 文件，+11801/−1912），其中**包括 r8.2 九个提交（23da9c1…71896d2）与 UI V1 设计升级十个提交（5197211…dbfb768）**，再加 AI V1.2 九个提交。
- 因此合并结果把 r8.2 与设计升级一起带入，包括两条待确认 migration 文件：
  - supabase/migrations/20261116_r82_accept_studio_invite.sql
  - supabase/migrations/20261116_r82_inventory_rpc.sql
  文件存在于仓库，**未执行**；迁移静态漂移检查（不连远程）退出 0。
- 两边同时修改 9 个文件；其中 5 个文本冲突，其余自动合并。

## 分支
local/integration-ui-ai-v1，从 00e6aed 出发，`git merge --no-ff` AI 分支（未 rebase，未改写历史）。

## 冲突决策
1. **src/db/runtime.ts**：采用 AI/r8.2 版（studioApiRead / studioApiRecipeRead / studioLedgerWrite / ForbiddenError、读路径不 push、库存写云端走 RPC）。保留 UI 的 WriteForbiddenError，改为 `extends ForbiddenError`，所有包装统一 403；取消入口无可信身份仍 fail-closed（http-guard 测试验证 owner/viewer 自称均 403、批次不变）。
2. **src/components/layout/app-shell.tsx**：采用 AI 设计升级版（侧栏分组展开/滚动、lg 断点、账号入口、工作室行），补回 UI V2 的 min-w-0 防横向溢出（外层、顶栏、main）。删除自动合并残留的 UI 旧 `json.value.mode` 片段。
3. **roast-batch-list.tsx / new-roast-wizard.tsx / workbench-view.tsx**：采用 UI V2 版（真实台账首页、批次列表筛选/列/CSV、一页快速创建），AI 线这三个文件的设计升级改动放弃（V2 交互优先）。
4. **src/app/ui-preview/lists/page.tsx**（AI 夹具页，调用旧 RoastBatchList props）：改为把夹具批次映射成 V2 RoastListRow；该页仅预览，链接指向夹具 id。
5. **multi-Lot**：领料路由仍是 studioApi + `multiLineIssueRefusal` → 409；未把 r82_roast_issue RPC 接到领料路由（该 RPC 只处理单数量）。新建页仍不允许多行领料。没有开放任何部分扣账路径。
6. AI 的分析、快照、样本资格、实验、知识晋升逻辑与入口（/production/suggestions、/production/experiments、/api/suggestions/*/explain 等）全部保留，未改动。
7. 色板：AI 线 UI 规范 V1.0 token（globals）自动合并保留，UI V2 组件使用同一 token。

## 合并后修复（小步提交）
- 492fe3a test：UI 线 `multi-lot-issue` 测试原本**锁定旧缺陷**（第二行不足时第一行扣账不回滚）。合入 r8.2 23da9c1（P0-1：withTransaction 遇 Result.err 回滚）后核心已整单回滚，测试改为断言回滚（A 仍 5000g、B 1000g、批次仍 draft、无领料单），并保留 HTTP 409 拦截断言。
- a405348 fix：r8.2 dd22164（P1-4 质量门禁）要求“有损耗必须填损耗原因”，但 weights 路由与批次工作台表单都没传 lossReason → 任何正常烘焙都无法保存重量（AI 线自身也有此缺口）。修复：路由透传 lossReason；工作台加“损耗原因”输入框 + “正常失水”一键填入（44px），客户端缺原因先提示；补 HTTP 测试（无原因被拒、有原因 200 且 loss=150g）。efficiency-ui 测试补原因。
- 34f4cb4 fix(nav)：新增 `resolveActiveNavHref`（跨所有分组最长前缀匹配），侧栏分组、设置区、手机“更多”面板统一使用，全站同一时刻只高亮一项（例：/settings/studio/members 原来“工作室”“成员”同亮）。加 12 条单测。
- 4d8681f chore：界面夹具 seed 补损耗原因。
- e44710d fix(shell)：本地模式顶栏由“演示工作室·演示”改为“离线台账”，与 V2 首页“离线台账，不是演示填充”一致。

## 检查（HEAD e44710d，日志 logs/final/）
| 检查 | 退出码 |
|---|---|
| npm ci | 0 |
| tsc --noEmit | 0 |
| eslint . | 0 |
| vitest run | 0（62 files / 233 tests） |
| next build | 0 |
| check-migration-drift（静态，不连远程） | 0 |
| 夹具 seed | 0 |
| 截图+溢出+侧栏单高亮 | 0（14/14 PASS） |
round1/ 保留合并后第一次真实结果：vitest 退出 1（2 failed / 219 passed），即上面两项修复的来源。

## 截图（隔离 SQLite 夹具，曲线 isDemo）
shots/：home、roast-workbench、roast-list、roast-new、ai-suggestions、ai-suggestion-batch、experiments，各 1440 与 390。results.json 记录 scrollWidth==innerWidth、侧栏激活项（均 ≤1）、页面错误 0。390 全页截图中底栏覆盖内容是 fullPage 拼接效果。

## 已知限制（仍阻止生产）
1. 多 Lot：本地 SQLite 核心已整单回滚（r8.2），但入口仍 409 拦截、UI 停用；云端 RPC 无多行领料事务，未在真实 Postgres 验证。
2. API 鉴权：除取消入口外，本地写 API 仍无服务端角色校验（本地模式本就无身份）；云端靠 studioApi 角色+RLS，未实测。
3. 事件核心仍非幂等（UI 锁定/重读只是缓解）。
4. 云端 RLS、JWT、Storage、同步、并发、真机均未验证；真实 LLM 未启用。
5. 两条 r82 migration 及所有迁移未执行；仓库 migration 与线上历史需人工对齐后才能 db push。
6. ui-preview/lists 批次列表链接指向夹具 id（仅预览页）。
