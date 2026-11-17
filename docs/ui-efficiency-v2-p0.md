# 烘焙效率界面 P0（受限开发版，不是生产就绪）

这是 P0 界面的受限开发版。库存事务、事件幂等和本地大部分写接口的鉴权都没有补上，不能当生产系统上线。

基线：`3ba847f`（r8.1，`main`）。工作分支：`cursor/ui-efficiency-v2-p0`。未推送、未开 PR、未合并、未部署、未写云端数据库。

## 备份

- 改前完整历史包：`artifacts/baseline/r8.1-3ba847f.bundle`
- 已用 `git bundle verify`，并 `git clone --mirror` 到临时目录，解析出的 HEAD 为 `3ba847f320bdad555f1afc262bb1c54494032015`
- 改前工作树干净，没有未提交改动需要另打补丁

## 改了什么

- 工作台改读现有台账。没有记录时是空态，并写明下一步。离线时标明本机台账。已标演示的杯测/订单不进统计。
- 烘焙批次列表：关键字、日期、状态、生豆、配方、机台、排序、列记忆（`sx_roast_columns_v1`）、多选后打开现有曲线叠加、导出当前结果、复制计划。
- 批次页收成工作台：已导入/已采集曲线回放、读数、失重率和发展时间比例（现有函数）、转黄/一爆/下豆。出豆重量仍走现有保存接口。结束后完整记录仍由现有结束流程生成熟豆批次。
- 新建改成一页。本机暂存和台账草稿都不扣库存。确认领料、开始、取消只调用已有状态转换。取消是新的 HTTP 入口，函数体未改；净领料不为 0 时服务会拒绝，页面先说明不会自动退料。

## 改前到改后（只计实际走通的点击）

改前新建是四步向导，这次没有对旧向导补记点击数。

| 场景 | 实测 |
| --- | --- |
| 首页「进行中」到烘焙中的批次工作台 | 2 次（点进行中，再点批次） |
| 列表筛选后比较两条曲线 | 4 次（关键字、两条勾选、比较） |
| 计划 80kg | 创建按钮禁用，没有提交 |
| 本机暂存后创建 0.2kg 草稿 | 3 次（改重量、保存到本机、创建）。保存没有请求批次接口；创建后状态是草稿，没有领料请求 |
| 复制最近一批计划 | 1 次。页面写明未复制出豆量、事件和领料 |
| 关掉「失重率」列并刷新 | 表头不再出现该列，设置仍在 localStorage |
| 手机「新建烘焙」 | 1 次进入新建页。工作台按钮高 44px；创建按钮滚入视区后不被底栏挡住 |

入豆在第一次验收里点过 1 次，之后按钮变成「入豆已记」，再次进入没有再提交。转黄在夹具里原本已有记录，按钮是锁定的。

## 验收命令

在本机、无云端凭据时：

- `npx vitest run`：120 项通过
- `npx eslint .` 通过
- `npx tsc --noEmit` 通过
- `npx next build` 通过

界面用隔离 SQLite（`scripts/seed-ui-efficiency-fixture.ts`，曲线文件 `isDemo: true`）和另一个空库。截图在 `docs/screenshots/ui-efficiency/`。生产页面不再引用 `workbench-demo.ts`。

## 没有改的库存核心和结构

相对 `3ba847f`，这些文件没有 diff：

- `src/db/sqlite-schema.sql`
- `src/services/inventory-service.ts`
- `src/services/roast-service.ts`
- `src/domain/inventory.ts`
- `src/domain/inventory-posting.ts`
- `src/domain/roast-batch.ts`
- `src/domain/roast-metrics.ts`

失重率仍是 `calculateRoastLossRate`，发展时间比例仍是曲线上的 `calculatePhaseMetrics` / 已存的 `phaseMetrics`。没有手填温度，没有模拟实时曲线，没有机台控制指令。

## 没做，或只做了受限说明

- 批次没有配方字段。列上是「未绑定」。只读角色不显示该列。没有新配方 schema。
- 烘焙流程不创建预留。页面只显示已有的在手、已放行、已预留和可用。
- 多行领料提交走现有 `createRoastBatchDraft` / `confirmRoastIssue`。浏览器验收只提交了单行；不足拒绝和草稿不扣库存有单测和集成测试。
- 事件服务不幂等。按钮锁定不能代替底层去重。
- 断网分支写了失败文案和本机暂存，这次没有拔网验证。
- 没有云端并发、RLS 和同步回写验证。配置了云端凭据时，首页会和其他业务页一样走现有的拉取/写回，这次环境没有凭据，没有执行。
- 全库搜索、扫码、经营分析和 P1/P2 库存重做没有做。顶栏搜索按钮保持禁用。

## 第二轮补验收

本地接口在多行领料上确认了核心缺陷，入口已停用，函数体没有改。

直接调用现有 `confirmRoastIssue`：

- 两行都够库存时，甲豆、乙豆各自按计划克数扣减，合计等于两行之和，批次变为就绪。
- 第二行库存不足时，第一行已经落账（5000 g 扣掉 3000 g 变成 2000 g），第二行不动，批次仍是草稿。原因是现有事务在返回错误结果时仍会提交，只有抛出异常才回滚。本轮没有改这个事务。

因此新建页和批次页停用多行「确认领料 / 领料并开始」。草稿仍可保存两行，且不扣库存。领料 API 在多行时直接返回 409，不调用领料函数。浏览器里：双行草稿后甲豆、乙豆克数不变；再 POST 领料得到 409，克数仍不变。单行领料把甲豆正好减少 1000 g，乙豆不变。

断网和丢响应（浏览器离线，以及请求已到达服务器后丢弃响应）：

- 离线点击创建后，本机暂存仍在；重新联网并刷新，恢复出 0.3 kg。
- 创建响应被丢弃时，列表只多一条批次；再次点击创建会接上这一条，不会再插一条。
- 入豆请求在服务器已写入后丢弃响应：事件从 12 条变成 13 条，按钮变为「入豆已记」，再点一次仍然是 13 条。结果不明时按钮锁定，并要求刷新，不把失败说成「未写入」。

无曲线批次：记入豆、转黄、一爆、下豆后结束，状态是待补全；再保存出豆重量并结束，生成熟豆批次。页面在导入前显示「没有可靠曲线」。导入演示曲线文件后出现温度和「演示数据」，不再显示那句空态。

只读：界面上「创建台账草稿」禁用。对不存在批次调用领料接口返回 404，不是 403。`LOCAL_ROAST_API_ENFORCES_ROLE` 为 false。云端 RLS 和同步没有测。

日志退出码都是 0：`artifacts/logs/vitest.exit`、`eslint.exit`、`tsc.exit`、`build.exit`。测试 126 项。浏览器记录在 `artifacts/logs/browser-accept.log` 和 `browser-event-abort.log`。

## 首页 390 宽

交互记录里的 `scrollWidth 552 > 390` 来自待办说明。那一行用了不换行，外层格子又按内容的最小宽度撑开，整页被拉宽。壳层和首页格子改为可以缩到视口内，长说明在行内截断，数字和按钮文案在格子里换行。没有用挡住整页滚动的办法。修后 390 与 1440 都是 `document.scrollWidth <= innerWidth`。四枚快捷按钮高度 44，点中的是按钮本身。把待办和数字换成超长字符串后，页面宽度仍不超过视口。

## 收尾边界

领料 HTTP 在调用 `confirmRoastIssue` 之前拒绝多行，返回 409。隔离库里真实的双行草稿（两仓都够 10000 g）被拒绝后，两笔在手仍是 10000 g，状态仍是草稿。单行 1000 g 仍走原来的领料，在手变为 9000 g。`confirmRoastIssue` 和 `withTransaction` 没有改。直接调用核心函数时，第二行不足仍会留下第一行。

新增的取消 HTTP 在没有可信服务端会话时返回 403，不调用 `cancelRoastBatch`。请求体里自称老板或只读都会被拒绝。真实草稿保持草稿，取消原因为空。云端只读角色要等服务端 `studio_members.role`，不信浏览器传来的角色。这次没有云端凭据，RLS 未测。

其余本地写接口（创建批次、单行领料、开始、事件、重量、结束、退料，以及库存和订单接口）仍然没有角色校验。这是禁止生产上线的限制，本轮没有改成全站鉴权。

事件服务仍不幂等。界面只在失败后重读批次；读不到就停下。多点一次仍可能写出第二条。

## 以后和另一条 AI 分支一起看的文件

`src/app/page.tsx`、`src/components/workbench/workbench-view.tsx`、`src/components/layout/app-shell.tsx`、`src/components/roast/new-roast-wizard.tsx`、`src/components/roast/roast-batch-detail.tsx`、`src/components/roast/roast-batch-list.tsx`、`src/components/curve/curve-overlay-panel.tsx`、`src/app/production/roasts/page.tsx`、`src/app/production/roasts/new/page.tsx`、`src/app/production/roasts/[id]/page.tsx`、`src/app/production/compare/page.tsx`、`src/lib/roast-labels.ts`、`src/components/ui/form-alert.tsx`，以及新增的 `src/domain/efficiency.ts`、`src/lib/load-efficiency.ts`、`src/components/roast/roast-curve-replay.tsx`、`src/app/api/roast-batches/[id]/cancel/route.ts`。
