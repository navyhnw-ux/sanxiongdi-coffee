# H1 应用侧核验报告

日期：2026-11-24。基线 commit `b5e2ad1db8436abaa0eb65be26e764f9a4b953d8`，tree `f3e42954069cfb60479c4dd7050e0ef5dbbf66a0`。

**H1 没有完整通过，不能进入多租户 PoC，也不能上生产。**

本代理没有数据库凭据，没有连接生产 `ehtorkecueqatwympgsy`，也没有连接 Staging `dcxnzyylpzjnalqdpwpt`。所附 SQL 只做兼容性阅读，没有执行。没有 push、没有 PR、没有合并 main、没有部署。补丁只留在临时工作树 `/tmp/sxd-h1-app-verify`（detached HEAD，与 main 同一 commit），main 工作区保持干净。`git apply --check` 对 main 通过，但没有把补丁写进 main。

## 结论分层

| 范围 | 结论 | 依据类型 |
|---|---|---|
| S1/S2/S4/S6/S7/S13 数据库修复 | 沿用证据包：79/79，应用→回滚→再应用 | 证据包〔已运行〕；本代理〔未重跑〕 |
| S12 泄露密码保护 | 未开启、未测试 | 〔未运行〕 |
| staff | 应用类型、邀请角色、证据包约束里都没有 staff | 〔未覆盖〕 |
| Vitest / tsc | 补丁前 233/233、tsc 0；补丁后 254/254、tsc 0、相关 eslint 0 | 〔已运行〕本地，无云端 |
| 成员/邀请与 H1 SQL 的应用合同 | 发现 0 行更新仍报成功；已写最小补丁，并用 mock 回归锁住 | 〔已运行 · mock〕 |
| 本地 Web 核心流程 | 页面与本地 SQLite 入库冒烟通过 | 〔已运行 · 本地 HTTP〕不是 Staging 浏览器，不是线上 |
| 真实 Staging 登录、邀请、角色错误展示、库存 RPC | 没有凭据，没有跑 | 〔未运行〕 |

## 已运行

1. 补丁前，临时工作树等于 main：`tsc --noEmit` 退出码 0；Vitest 62 files / 233 tests 通过。日志 `baseline-tsc-vitest.log`。
2. 补丁后：`tsc --noEmit` 退出码 0；Vitest 64 files / 254 tests 通过（新增 21）；改动文件 eslint 退出码 0。日志 `after-vitest.log`、`after-tsc.log`。
3. 新增 21 个测试分成两类：
   - 8 个纯函数测试，不连数据库。
   - 13 个路由测试，用假的 Supabase 客户端。它们验证 HTTP 合同，**不能**称为真实 Web 或线上通过。
4. 本地 Next.js 16.4.6，`http://127.0.0.1:3847`，启动时 `NEXT_PUBLIC_SUPABASE_URL` 为空，SQLite 在 `/tmp/h1-web/smoke.sqlite`。日志 `local-web-smoke.log`、`next-dev-pane.txt`。
   - 页面 200：`/`、`/settings/studio/members`、`/inventory`、`/inventory/receipts/new`、`/login`。响应里没有两个已知项目 ref。
   - `GET /api/studio/members` 返回 `mode=local`（演示数据）。
   - 本地邀请 `roaster` 返回 `mode=local`；邀请 `owner` 返回 400 `INVALID_INPUT`。
   - 本地 `PATCH /api/studio/members` 仍返回 `mode=local`。这只说明演示模式还在，**不能**证明云端 403。
   - 本地入库：1000 克 pending 过账一次，`onHandGrams=1000`、`pendingQty=1000`、`releasedQty=0`。同一幂等键再过账，库存不变，流水只有 1 条 1000 克。负数克被拒，库存仍是 1000。这是本地 SQLite 事务，不是 Staging RPC。

## 静态审查

阅读了证据包 `h1-apply.sql`、`REPORT.md`、`CLOUD-INTEGRATION.md`，以及 main 上的成员/邀请路由、`accept_studio_invite` 仓库 migration、库存写路径 `studioLedgerWrite`。

- 演练脚本会：收紧成员插入策略、限制邀请更新、用触发器挡住 manager 操作 owner、接受邀请时保留更高角色并返回实际 `role`、空邮箱改为 `EMAIL_MISMATCH`、撤销 anon/PUBLIC 对 SECURITY DEFINER 的 EXECUTE、撤销 anon 对幂等表的 SELECT。
- 脚本没有改库存函数体，没有动 S3，没有改注册触发器，没有新租户表。
- 仓库 migration `20261116_r82_accept_studio_invite.sql` 仍是旧语义：冲突时 `set role = excluded.role`，邮箱为空时跳过校验。本补丁没有改这个文件，也没有把它当成可上线 migration。
- 应用接受邀请后，页面只显示接口返回的文案并跳到成员列表，成员列表再向 `GET /api/studio/members` 取角色。页面本身没有把邀请单角色写进本地状态。
- `GET /api/studio/members` 和未传 `studioId` 的邀请创建，仍使用第一条 active owner/manager。这次没有改「当前工作室」产品，也没有做租户解析器。
- 同步心跳只更新当前用户自己的 `last_active_at`。H1 触发器允许这种不改角色、不改绑定的更新。路由未改。
- 库存云端写路径仍走用户 JWT 的 RPC；没有 service_role。本地无凭据时仍走 SQLite 事务服务。补丁没有改 `src/domain`、`src/services` 或库存路由。
- 成员页 `changeRole` / `removeMember` / `revokeInvite` 仍不读取响应状态。云端 403 不会在这个页面上显示。按任务要求没有改 UI。

## 应用缺陷与补丁

云端成员 `PATCH` 在 RLS 更新 0 行且没有 error 时返回 `ok: true`。邀请撤销同样会把 0 行说成已撤销。接受邀请接口丢掉了 RPC 返回的实际角色。客户端只要带上别的工作室 `studioId`，邀请创建原先不先核对操作者是不是该工作室的老板或管理。

补丁只改应用响应，不改业务计算公式：

- 先读目标成员，再读操作者在**该工作室**的 active 角色。manager 变更 owner 行、或把任何人改成 owner，返回 403 `OWNER_REQUIRED`，并且不发更新。
- 更新后用 `select().maybeSingle()`。0 行返回 403 `UPDATE_REJECTED`，文案是「未能更新：没有写权限，或记录不存在」。成功响应使用数据库返回的角色和状态。
- 撤销邀请同样先核对老板/管理，再确认受影响行。
- 接受邀请把 RPC 的 `role` 原样放进响应。没有角色字段时返回 `null`，不另造一个邀请角色。
- `staff` 被拒绝。没有新增这个角色。
- 路由继续用 `createServerSupabaseClient()`，源码中没有 service_role。

补丁文件：`h1-app-member-compat.patch`（`git apply --check` 通过）。未提交，未推送。

## 与已演练 SQL 的兼容性

| 项 | 应用侧 | 本轮验证 |
|---|---|---|
| S1 禁止自插 owner | 成员路由不提供自插；加入走 `accept_studio_invite` | 静态。没有对 Staging 重放 |
| S2 受邀人不能改邀请 | 撤销接口不再把 0 行当成功；接口只写 `revoked_at` | mock〔已运行〕 |
| S4 anon 不能执行 SECURITY DEFINER | 应用不使用 anon 客户端，也不使用 service_role。authenticated 执行权按证据包保留 | 静态。没有 anon 实呼 |
| S6 manager 不能动 owner；接受邀请不降权 | 应用预检与 0 行检查；响应角色以 RPC/更新行返回值为准。最后一位老板保护没有加 | mock〔已运行〕。真实账号未跑 |
| S7 anon 不能读幂等表 | 应用不直接读该表 | 静态 |
| S13 空邮箱拒绝 | 既有映射已把 `EMAIL_MISMATCH` 转成「请使用受邀邮箱登录后再接受」 | mock 错误字符串〔已运行〕。没有空邮箱真实用户 |
| S12 | 无 Auth 配置入口 | 〔未运行〕 |
| 库存规则 | 补丁未改过账、损耗、预留、配方、烘焙 | 原有集成测试〔已运行〕；本地 HTTP 入库冒烟〔已运行〕；Staging RPC〔未运行〕 |

## 明确缺口

- S12：泄露密码保护开关和弱/泄露密码拒绝测试都没有做。
- staff：不存在，未覆盖，未新增。
- 真实 Staging 浏览器：未登录、未邀请、未接受、未看角色错误、未走云端库存。本地页面冒烟不能代替。
- 成员页不展示 PATCH/撤销失败。要显示错误需要改 UI，本轮按授权没有改。
- 证据包里的 79 条 SQL、回滚和 Security Advisor 本代理没有重跑。
- 仓库旧 migration 与 Staging 函数不一致。在单独批准并把演练脚本收成 migration 之前，不能把补丁或 SQL 上到生产。

## 产物

目录：`/opt/cursor/artifacts/h1-app-verify/`

| 文件 | SHA-256 |
|---|---|
| `baseline-tsc-vitest.log` | `ba14962472d44f9694f2f36f32503f056bbd4345fa4a2496149a89e096d0077e` |
| `after-vitest.log` | `47d636fb4e41421a1f5cfd9f89c7a707495f471b47c0854d45de8ab1be8a32dc` |
| `after-tsc.log` | `7ab6b99dedd3584b7664c4fb46bbe8803a13d0bbd0b78e61248e5baa3e86e6e3` |
| `local-web-smoke.log` | `085aa120888c446b78a76182b2b2e788de5bef2fdf5334f41666179119283659` |
| `local-web-smoke.mjs` | `717fa1d2ea4112ea6dcc37920329785a2813ab8b3e1155ea715ca1006c0387de` |
| `h1-app-member-compat.patch` | `069f599d33369963cba0df86186f0949b1e594106545b19f713da13e230d460e` |
| `next-dev-pane.txt` | 启动记录，确认 Supabase URL 未设置 |
| `REPORT.md` | 本报告 |
