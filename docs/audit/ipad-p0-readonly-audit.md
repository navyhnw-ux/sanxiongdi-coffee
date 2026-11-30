# 三兄弟咖啡 OS · iPad 端 P0 只读审计

- 日期：2026-11-26（北京时间，Asia/Shanghai）
- 性质：只读审计与报告。不是 M0 验收，也不是 P1 实现开工。
- 代码基线：GitHub `navyhnw-ux/sanxiongdi-coffee` 的 `main` / tag `v0.9.0` = 提交 `b5e2ad1db8436abaa0eb65be26e764f9a4b953d8`（提交时间 2026-11-24 16:03，北京时间）。树 SHA `f3e42954069cfb60479c4dd7050e0ef5dbbf66a0`。
- 本地副本：`/workspace/threebro/integration/repo` 当时 HEAD 为 `8b09f620266da9801a7bd4383f4cc118f59ccdc2`（`staging/saas-m0-h1`，仅文档晚于 v0.9.0），工作区干净。本地对象库没有 `b5e2ad1` 这个提交对象，但 `local/integration-ui-ai-v1` 的 `af28bd447c008c7f46234bfc229f289073bb0a12`（`chore(release): v0.9.0`）与基线是同一棵树。本次一律用 `git show af28bd4:…` / `git grep … af28bd4` 只读，未 checkout、未改文件、未新克隆。
- 远程核对：GitHub `list_tags` 确认 `v0.9.0` → `b5e2ad1…`；`get_commit(main)` 当时亦为同一提交。
- 数据库：本次未连接 Production 或 Staging，未跑 SQL / 测试。成员与邀请缺陷引用已有审计与 H1 报告，不把 H1 补丁当成已入库修复。
- M0 状态：继续为 **BLOCKED**（背景约束）。本次不重跑 M0/H1，不部署，不改环境变量，不处理 Vercel 绑定。

## 证据分层

| 类型 | 含义 | 本次范围 |
|------|------|----------|
| 已执行代码审查 | 对基线树实际打开/检索源码与配置 | 路由、布局、PWA、现场页、曲线/串口 API、角色、同步、登录、订单取消、邀请接受等 |
| 静态规格对照 | 把代码对照已冻结文档，不改方向 | UI 规范 V1.0（`docs/design-system.md` / `DESIGN.md` / `globals.css`）；门店方案 v3.3（`/workspace/threebro/reviews/store-ops-plan-v3.3-20261118.md`）；既定多端计划（P0→P5） |
| 已有证据引用 | 引用既有审计/H1，本次未再验证其运行结果 | `/workspace/threebro/audits/members-vs-studio-v0.9.0.md`；`/workspace/threebro/h1/app-verify/REPORT.md`（明确：最小补丁未入库） |
| 推测 | 未在真机或运行时观察到，只根据 API/浏览器能力推断 | 例如：iPad Safari 无 Web Serial；轮询跟随的延迟与负载 |
| 未执行 | 明确没做 | 未在真机 iPad 或浏览器打开任何页面；未连库；未跑测试；未改代码；未 push / PR / 部署 / tag |

## 主要结论

1. 仓库没有 `/tablet` 路由、没有 PWA `manifest` / Service Worker、没有面向平板的独立壳。根布局仅声明 `appleWebApp.capable`，导航在 `lg`（1024px）在「桌面侧栏」与「手机底栏」之间切换，没有单独的 iPad 断点。
2. 现有 Web「车间现场」`/production/live` 可刷新批次、记录事件、在草稿/就绪态领料并开始烘焙，但**不显示温度**。BT/ET 采集只在 `/production/machines` 的 `HbConsole`，依赖本机桌面 Chrome/Edge 的 Web Serial；iPad 不能做机边直连（计划也要求直连仍在插着烘豆机的电脑上进行）。
3. 曲线采样可通过写接口追加到云端快照，并可用 `GET /api/roast-batches/:id/curve?latest=1` 与批次详情读取。但曲线工作区不轮询，代码中未见 Supabase Realtime 订阅。跨设备「看同一炉温度」在产品上尚未做成跟随界面，只能另做只读轮询（或以后再批实时通道）。
4. 库存有现成列表/流水只读接口，现场页不展示库存。仓位表只有 `code` / `name` / `is_default`，没有门店、吧台或库房类型。
5. 离线能力仅是 `navigator.onLine` 提示，以及未配置 Supabase 时的本机 SQLite「离线台账」。云端模式下没有可安装 PWA，也没有离线队列。同步页的 `pendingChanges: 0`、`conflicts: []` 在接口里写死。
6. 登录可复用现有 `/login`（邮箱密码或魔法链接）。角色只有老板 / 管理 / 烘豆师 / 只读，没有店员。`AppShell` 在成员接口返回前默认按「老板」渲染导航。
7. UI 规范 V1.0 的色板已在 `globals.css` 落地，Web 布局也符合「桌面侧栏+顶栏、手机底栏+单列」。门店 v3.3（店员、寄存、吧台调拨、按杯约 18g、300 天保质期等）在 v0.9.0 代码和 schema 中不存在，属 P2 缺口，不改变「下一步仍是 P1」的顺序。
8. AI 约束在现有 Web 中已有对应：袋标识别只回填草稿并要求核对；建议报告写明「禁止自动下发」；串口发送前校验只读命令。P1 不得把机台控制放到 iPad。
9. 已知成员缺陷在基线代码中仍在：注册自动建空工作室、解析成员时取最早或未排序的第一条、成员 `PATCH` 在 0 行更新时仍返回成功、接受邀请响应丢掉 RPC 角色。H1 曾写最小补丁但未入库，不得视为已修复。受邀焙焙师在 iPad 上可能落入空台账，这是 P1 可用性阻塞，须用户拍板后另修，不是新壳能绕过的。
10. P1 建议边界：在独立分支新增 `/tablet` 焙焙师只读跟随壳，复用现有读接口，不改现有 Web 工作台业务与导航。要使 `/tablet` 不套进 `AppShell`，需对根布局 `src/app/layout.tsx` 做小改，必须先批准。本次审计不开始 P1 实现。M0 仍为 BLOCKED。

## 1. 壳、PWA 与断点

| 项 | 现状（代码审查） | 缺口 | 风险 | 改现有 Web | 阻塞 P1 |
|----|------------------|------|------|------------|---------|
| `/tablet` 路由 | `src/app/` 无 `tablet` 段；应用页为工作台/生产/库存/经营/设置/登录/欢迎/邀请等 | 计划中的 iPad 壳不存在 | 若把现有工作台直接当 iPad 产品，会把完整 Web 导航与写操作带上机边 | 否（应新增路由） | 否，P1 本来就要新增 |
| PWA | `package.json` 无 `next-pwa` / Workbox；`public/` 仅有默认 SVG；无 `manifest.webmanifest`、无 Service Worker。根布局有 `appleWebApp.capable`、`themeColor #314235`、`viewportFit: cover` | 不能作为可安装、可离线的 iPad PWA | 仅靠 Safari「添加到主屏幕」时图标与独立显示不可靠（未在真机验证） | 若把 manifest 挂到根布局会波及 Web，须批准；也可随 `/tablet` 新增 | 否 |
| 平板断点 | `AppShell` 侧栏 `hidden lg:flex`，底栏 `lg:hidden`，即 1024px 二分。现场页有 `landscape:` 布局，但无 `md`/`tablet` 专用壳 | iPad 竖屏（常见 744–834px）会走手机底栏；横屏通常走桌面侧栏 | 机边竖屏被底栏占位，横屏又套完整侧栏，都不是焙焙师模式 | 不改现有断点；新壳自管布局 | 否 |
| 根布局包裹 | 除 `/login`、`/welcome`、`/invite*`、`/auth*` 外，全部页面包在 `AppShell` 内（`src/app/layout.tsx`） | 新路由默认会带上现有工作台导航 | 不做小改就无法做独立壳 | **须批准** 给 `layout.tsx` 增加 `/tablet` 为 `bareShell`（或等价排除） | 不批准则无法「独立壳且不改工作台观感」 |

## 2. 焙焙师机边：温度、事件、库存、曲线

| 项 | 现状 | 缺口 | 风险 | 改现有 Web | 阻塞 P1 |
|----|------|------|------|------------|---------|
| 温度 | `HbConsole`（`/production/machines`）用 Web Serial 或模拟器轮询（约 2s / 4s），POST 到 `/api/roast-batches/:id/curve/live/start` 与 `…/live/:runId`。命令发送前 `assertReadOnlyCommand`，文案禁止 OT1/OT2 等控制指令。`/production/live` 不含温度 | iPad 无 Web Serial。没有跟随端 UI，曲线页不轮询 `GET …/curve?latest=1` | 电脑未开录制或未写入云端时，iPad 无温度可看。每轮追加走 `studioApi`（默认写回整工作室快照），跟随端若高频轮询会加重负载与覆盖风险（快照并发问题见既有后端审计，本次未再连库） | 否（新增跟随页/可选只读接口）；不要改现有串口页除非另批 | 否（产品上依赖「电脑正在录制并写回」） |
| 事件 | 现场页可 POST `/events`（入豆/转黄/一爆等）。批次 `GET` 详情含 `events`。事件路由只有 POST，无独立 GET | 现场页不展示已记录事件时间线，也不自动轮询 | 误把现场页当只读查看，会把「开始烘焙 / 领料 / 记事件」写入口带到 iPad | 否（跟随页读详情即可） | 否 |
| 库存 | 有生豆列表、流水、熟豆/成品等页面与 API。`GET /api/roast-batches` 为 `studioApiRead`。现场页不展示库存/领料余额。`locations` 无类型字段 | 机边一屏看库存未做。门店/吧台分仓是 P2 | 只读跟随若误用默认可写的 `studioApi` GET（例如 `GET /api/orders`），可能整库回写或让只读角色 403 | 否（P1 只用已有只读接口） | 否 |
| 曲线 | `CurveWorkspace` SSR 载入最新 run，可看 BT/ET；导入/分析在电脑侧。无实时跟随 | 第二台设备打开曲线页只会看到载入当时的快照，需手动刷新 | 把「有曲线页」说成「可在机边看同一炉实时曲线」会过称 | 否 | 否 |

数据路径（静态对照 + 推测，未在双设备上跑通）：插着烘豆机的电脑（Chromium Web Serial）→ 直播追加 API（写路径，云端模式下 pull/push 快照）→ iPad 轮询只读 GET。iPad 不直连烘豆机。

## 3. 离线、同步、登录、角色

| 项 | 现状 | 缺口 | 风险 | 改现有 Web | 阻塞 P1 |
|----|------|------|------|------------|---------|
| 离线 | `OfflineIndicator` 只读 `navigator.onLine`。无 SW、无离线缓存、无待同步队列 | 不能在断网时继续看已缓存的炉温/库存 | 若 P1 宣称离线可用会不实 | 否 | 否（P1 应明确：在线跟随） |
| 同步 | 云端：`withStudioDb` 按当前工作室拉快照到内存 SQLite，仅写路径 push。设置 → 数据同步可看连接状态；`pendingChanges`/`conflicts` 写死为空。未配置凭据时走本机 SQLite，中间件不强制登录 | 多设备之间不是实时通道；冲突检测未实现 | 现场写事件与电脑追加曲线并发时，存在快照覆盖风险（既有审计已指出 cloud-bridge 非事务整行 upsert；本次未再复核桥接实现细节以外的运行证据） | 不在 P1 重构同步层（若要改属另批） | 不阻塞做只读跟随；阻塞「可靠的多端同时写」 |
| 登录 | 配了 Supabase 则中间件要求登录，API 未登录 401，可带 `?next=`。支持密码与魔法链接 | 无独立 iPad 登录页（可复用） | iPad Safari 对 Cookie 会话、添加到主屏幕后的会话持久化**未在真机验证** | 否 | 未验证，不作为代码阻塞，但是验收前必须真机测 |
| 角色 | `owner` / `manager` / `roaster` / `viewer`。配方对只读不可见。云端写路径按角色拒绝；注释写明本地批次 API 并不强制角色（`LOCAL_ROAST_API_ENFORCES_ROLE = false`） | 无 `staff`。成员解析见第 6 节 | `AppShell` 默认 `role = "owner"`，接口失败或返回异常时可能露出不该有的写入口 | 修默认角色属于改现有壳，须另批；P1 新壳应 fail-closed | 见第 6 节：受邀人空工作室会阻塞可用性 |

## 4. 与冻结规格的对齐

### UI 规范 V1.0

代码中的 `:root` 令牌与规范一致：背景 `#F8F7F1`、主色 `#314235`、辅助 `#795C46`、提醒 `#C47A3C`、异常 `#B7473C`、边框 `#E7E3D9`。桌面侧栏+顶栏、手机底栏+单列、主操作最小高度 44px（`min-h-11`）已在 Web 工作台落地。现场页另有 `.floor-dark` 暗色变体。P1 新壳应复用这些 CSS 变量，不新开色板，不照搬 Cropster 品牌。

### 门店运营功能方案 v3.3（2026-11-18 冻结）

v3.3 规定：工坊加一个门店；点单收银暂无、手工记；不接秤；整包熟豆与生豆现烘；杯售豆由工坊散豆调拨到吧台；店员角色；寄存核销须店员确认并留记录；默认按杯扣、可改按克，每杯约 18g；保质期 300 天，过期只提醒仍可冲，每 30 天提醒一次。

在 v0.9.0 的 `src/` 与 `sqlite-schema.sql` 中检索，没有寄存、店员、按杯扣减、吧台调拨等对象（`config.toml` 里的 Clerk 注释与店员无关）。现有经营模块是工作室订单/发货/退货/盘点，取消未完成订单只释放未出库预留，已完成订单不可取消，没有「作废已过账销售单须先冲销库存」的专用路径。这些记为 **P2 缺口**。P0 建议的下一步仍是 P1，不因门店缺口改顺序。v3.3 文内「开工基线仍是 r8.1」的表述相对今日 `main = v0.9.0` 已过时，只说明该文档写成日期，不视为代码事实。

### AI 约束

- 袋标：`LabelOcrDraft`，入库表单 `applyOcrDraft` 后提示「请核对后再确认入库」。符合「只做草稿回填」。
- 建议引擎：报告文案含「禁止自动下发」，规则版本可追溯。未见把建议自动写回烘焙参数的路径（代码审查，未跑建议用例）。
- 机台控制：串口层只读命令校验；现场页写明不下发控制指令。P1 跟随页不得增加任何下发入口。

## 5. P1 建议边界（焙焙师 iPad）

**建议范围（不改现有 Web 工作台业务/导航/Design System）：**

- 在独立 Git 分支新增 `src/app/tablet/**`（或路由组）与专用壳：登录后进入焙焙师模式，一屏查看当前炉次温度、事件、曲线与相关库存。
- 复用已有只读 API：`GET /api/roast-batches`、`GET /api/roast-batches/:id`（含事件与领料净重）、`GET /api/roast-batches/:id/curve?latest=1`、生豆/流水只读接口。用轮询实现跟随，不在 P1 引入新的机台协议。
- 复用 `/login?next=/tablet…`，沿用四角色；焙焙师/老板/管理可看跟随页，只读可看、不可写。P1 默认不做现场写（记事件/开焙/领料）；若产品坚持 iPad 记事件，须单独批准，且仍不得下发机台指令。
- PWA：仅为 `/tablet` 增加 manifest 与图标；P1 不承诺离线可写。
- 机边直连与模拟器继续只留在插着烘豆机的电脑上的现有页面。
- 不合并 main、不开生产部署、不打 tag、不改 `supabase/migrations`、不改环境变量。M0 保持 BLOCKED。

**须先批准才能动的现有文件（小改，不是整仓重构）：**

- `src/app/layout.tsx`：把 `/tablet` 列入 `bareShell`，否则新页会套上现有 `AppShell`。
- 不要把 PWA manifest 不经批准挂到全站根元数据。
- 不要为了 iPad 去改现有导航、断点、现场页或 Design System。
- 不要在 P1 重构 `cloud-bridge` / 快照写回；若证明轮询不可用，再单独立项只读跟随接口（仍尽量不改现有页面）。

**看似不改 Web 就做不成、必须标出并等待批准的：**

- 独立壳本身依赖根布局排除（上条）。
- 受邀焙焙师要看到老板台账，必须修成员/工作室解析（触发器、取最早工作室等）。这是现有后端/账号模型，不是 iPad UI 能单独修好的；修之前 P1 只能在「同一账号、单一工作室」的前提下做界面，不能声称邀请流程可用。
- 若要求 iPad 离线可用或实时亚秒级温度，必须另批离线方案或 Realtime，超出「新增壳 + 轮询已有 GET」。

**明确不做（本阶段）：** P2 店员称重销售、P3/P4 小程序、改生产数据库、重跑 M0/H1、Vercel Git 绑定、把 H1 成员补丁直接入库。

## 6. 已知缺陷对 iPad 的影响

只引用已有证据与本次对**基线代码**的复核。H1 应用侧最小补丁「已写但未入库」，**不得当作 v0.9.0 已修复**。

| 缺陷 | 证据 | 对 iPad / P1 的影响 |
|------|------|---------------------|
| 注册自动建空工作室；受邀后业务读写取最早成员记录，常落到自己的空工作室 | 成员审计 R1；代码复核：`resolveStudioAccess` 按 `created_at` 升序 `limit(1)`（`src/db/runtime.ts`）；`GET /api/studio/members` 为 `limit(1)` 且未排序 | **可用性阻塞**：受邀焙焙师在 iPad 上可能看到空台账，而不是工坊进行中的炉次。取决于用户是否允许一个账号属于多个工作室，须拍板后再修 |
| 成员 `PATCH`（及类似更新）在 0 行时仍返回成功 | H1 `app-verify/REPORT.md`：云端 PATCH 在 RLS 更新 0 行且无 error 时 `ok: true`。基线代码末尾仍直接 `ok: true, value: { id, …patch }` | iPad 若以后做成员相关操作会误报成功；P1 只读跟随不调用 PATCH，但说明权限层仍不可靠 |
| 接受邀请丢掉 RPC 返回的实际角色 | 同上 H1 报告；基线 `POST /api/studio/invites/accept` 只返回 `message` 与 `studioId`，不含 role | 接受邀请后的客户端角色展示可能不准；真正授权仍看库中成员行。与空工作室问题叠加时更难排查 |
| `AppShell` 默认角色为老板 | 本次代码审查 `app-shell.tsx` | 若新壳复制该默认值，接口异常时会露出写入口。P1 新壳应在角色未知时按只读处理 |
| 本地 API 不强制角色 | `LOCAL_ROAST_API_ENFORCES_ROLE = false` | 仅影响未配 Supabase 的本机模式；云端写路径有角色检查。P1 验收应以云端 Staging 为准，且不得把本地预览当成权限已通过 |

成员与工作室是同一套表、同一套四角色、同一套邀请流程（见成员审计，本次不重做整份）。店员是否作为第五角色仍待拍板，P1 不假设已定。

## 7. 待用户拍板、且可能影响 P1 的问题

不得在审计中假定已决。

| 问题 | 与 P1 的关系 |
|------|----------------|
| 一个账号能否属于多个工作室；若不能，受邀注册是否还自动建空工作室 | **直接影响 P1 可用性**。不裁决并修复前，受邀焙焙师跟随页不可靠 |
| 工作室 / 成员菜单是否合并 | 不阻塞新增 `/tablet` 壳（那是现有 Web 设置信息架构） |
| 管理员能否改老板、转让是否单独流程 | 不阻塞只读跟随；属于成员权限，须另批才改 |
| 店员是否作为第五角色 | 不阻塞 P1（焙焙师用现有 `roaster`）。阻塞 P2 |
| 是否继续开放注册；付费升级与泄露密码保护 | 不阻塞壳开发；影响 Staging/账号安全验收 |
| 15 个新函数的 anon 权限是否收紧 | 不阻塞只读跟随界面；属安全另批，P1 不得扩大 anon 权限 |
| Vercel Git 自动部署方案 | 不阻塞写代码。预览发布仍可能走现有手动上传；不得为 P1 改绑定或环境变量 |

## 8. M0 背景约束

M0 仍为 **BLOCKED**。本审计不把它当作已通过，也不把任何 Staging 演练结果写成 P0 新证据。P1 若获准开工，也应留在独立分支，不合并 main，不部署生产，不改生产/Staging 数据库结构。

## 9. 未执行项

- 未在真机 iPad、iPad 模拟器或桌面浏览器打开工作台、现场页、曲线或登录页。
- 未做双机联调（电脑录制 + 另一设备拉曲线）。
- 未连接 Production / Staging 数据库，未跑 SQL，未跑应用测试，未重跑 M0/H1。
- 未修改任何代码、迁移、配置或环境变量。
- 未 push、未合并、未开 PR、未部署、未打 tag。
- 未处理 Vercel 绑定。
- 未联系其他 bot，未宣布可以开始 P1 实现。

## 附录：关键路径（基线树）

- 根布局与 PWA 声明：`src/app/layout.tsx`
- 壳与断点：`src/components/layout/app-shell.tsx`、`nav-items.ts`
- 现场页：`src/app/production/live/page.tsx`、`src/components/roast/floor-mode.tsx`
- 串口与直播写：`src/components/machine/hb-console.tsx`、`src/lib/hb-web-serial.ts`、`src/app/api/roast-batches/[id]/curve/live/*`
- 曲线读：`src/app/api/roast-batches/[id]/curve/route.ts`、`src/components/curve/curve-workspace.tsx`
- 数据入口：`src/db/runtime.ts`、`docs/supabase-sync.md`
- 角色：`src/lib/studio-roles.ts`、`src/lib/role-access-matrix.ts`
- 邀请接受：`src/app/api/studio/invites/accept/route.ts`
