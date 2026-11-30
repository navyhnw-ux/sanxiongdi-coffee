# 成员 vs 工作室：重复功能审计（v0.9.0）

- 日期：2026-11-24（北京时间）
- 范围：只读。未改代码、数据库、GitHub、Vercel。
- 代码：`/workspace/threebro/integration/repo`，本地 HEAD `af28bd4 chore(release): v0.9.0`（父提交 `e44710d`）。本地仓库里没有 `b5e2ad1` 这个对象，GitHub 上的 v0.9.0 提交是云端助手另做的，按约定内容一致，但这里没有逐字节核对。
- 数据库：Supabase `ehtorkecueqatwympgsy`，只读 SQL，只统计数量。
- 文档：unified-spec-v1 补丁（`docs/audit/*`、统一开发规格 v1.0）、`reviews/store-ops-plan-v3*.md`。

## 结论

**没有两套成员系统。**「工作室」和「成员」用的是同一套数据（`studios` + `studio_members` + `studio_invites`）、同一套四角色（owner/manager/roaster/viewer）和同一个邀请流程。「工作室」页只是一个跳转菜单（成员管理 / 数据同步 / 欢迎页），自己不管理任何数据。

真正的问题出在下面这几处**表层重复**和**概念重叠**：

1. 导航重复：设置组里「工作室」和「成员」是两个菜单项，「工作室」页又链接到「成员」页，等于同一个目的地点两次。「工作室」页本身没有实际功能，比如不能改名、不能创建、也不能切换工作室。
2. 「创建工作室」和「加入工作室」冲突（**这是实际 bug，影响最大**）：每个新注册的用户都会被 `handle_new_user` 触发器自动建一个自己的工作室，并成为老板。受邀的人注册以后再接受邀请，就同时属于两个工作室。代码里有 5 处按「我的第一条有效成员记录」去取工作室：业务读写（`runtime.ts`）按 `created_at` 升序取，取到的是**他自己那个空工作室**；成员页、同步页、取消批次和邀请这几处没有排序，取到哪个工作室不确定。结果就是被邀请的烘豆师登录后，看不到老板的台账。目前线上只有 1 个用户和 1 个工作室，所以这个问题还没暴露。
3. 工作室名字存了两份：`profiles.studio_name` 和 `studios.name` 都在注册时写入，之后不会同步。界面只读 `studios.name`，`profiles.studio_name` 已经没人读了。
4. 数据归属有两把钥匙：业务表里同时有 `owner_id`（旧的单人模式）和 `studio_id`（工作室模式）。云端 RLS 用 `studio_id`；本地 SQLite 还用 `owner_id`，靠 `pickDataOwnerId` 把工作室换算成老板的 user_id。这是过渡期的设计，不算重复功能，但它属于「成员/工作室」底座上的重复概念。
5. 本地演示的成员名单（`src/data/studio-demo.ts`）和云端 `studio_members` 并存：没配 Supabase 时，成员页显示 3 个虚构成员，改角色、邀请、撤销都只返回假成功，不会保存。
6. 计划中的门店「店员」：store-ops v3/v3.1/v3.3 规定把 `staff` **作为第 5 个角色加进同一张 `studio_members`**，并新增 `canWriteStorefront` 等判断函数；`staff_member_id` 指向同一套成员。按这个设计**不会**另起一套员工表，方向是对的。只要实现时不新建 `store_staff`/`employees` 表就行。
7. 人员信息用自由文本记：`roast_batches.operator_name`、杯测里的 `cupper_name` 是手填的名字，和成员表没有关联。这是概念上的重叠，暂时没有冲突。

## 清单

### 界面（页面 / 菜单）

| 路径 | 作用 | 谁用 |
|---|---|---|
| 菜单 设置 → 工作室 `/settings/studio` | 静态链接列表：成员管理、数据同步、欢迎页 | 所有登录用户 |
| 菜单 设置 → 成员 `/settings/studio/members` | `MembersView`：成员列表、改角色、移除、邀请、撤销邀请 | owner/manager 能操作，其他角色只能看 |
| `/settings/sync` | 数据同步页，显示工作室名 | 所有人 |
| `/welcome` | 入门清单：「创建或加入工作室」链接到 /settings/studio（那里没有创建或加入的功能），「邀请成员」链接到成员页 | 新用户 |
| `/login?invite=` → `/invite/accept?token=` | 受邀人登录后接受邀请 | 受邀人 |
| 顶栏 `app-shell` | 读 `/api/studio/members` 取角色，读 `/api/studio/sync` 取工作室名 | 所有人 |

### 接口

| 接口 | 作用 |
|---|---|
| `GET/PATCH /api/studio/members` | 读当前工作室和成员；改角色或状态（权限只靠 RLS 拦） |
| `GET/POST/DELETE /api/studio/invites` | 邀请列表、新建邀请（只存令牌的哈希值，邮件发送还没接）、撤销邀请 |
| `POST /api/studio/invites/accept` | 调用 RPC `accept_studio_invite` |
| `GET/POST /api/studio/sync` | 返回工作室名和角色；POST 是心跳，会更新 `last_active_at`（RLS 只允许 owner/manager 改，烘豆师或只读成员调用时什么也不会更新） |

### 公共模块

`studio-roles.ts`（角色、中文标签、canManageMembers/canWriteBusiness 等判断）、`role-access-matrix.ts`（权限矩阵测试）、`studio-access.ts`（pickDataOwnerId 等）、`use-studio-access.ts`（前端 hook）、`invite-token.ts`、`runtime.ts::resolveStudioAccess`、`trusted-write.ts`、`cloud-bridge.ts`（按 `studio_id` 同步，profiles 例外）、`owner.ts::LOCAL_OWNER_ID`、`data/studio-demo.ts`。

「查当前用户有效成员记录」这段查询在 5 个地方各写了一遍：members、invites、sync、runtime、trusted-write。只有 runtime 加了排序。

### 数据库（线上实查）

| 对象 | 状态 |
|---|---|
| 表 | `studios`、`studio_members`、`studio_invites`、`profiles`、`studio_rpc_idempotency`（不存在 staff/employees/team 表） |
| 数量 | auth 用户 1；profiles 1；工作室 1；成员 1（owner/active）；邀请 0；每个用户最多 1 个工作室；没有用户缺少成员记录；profiles.studio_name 和 studios.name 不一致的行数为 0 |
| RLS | studios / studio_members / studio_invites 各有 4 条，profiles 3 条（只能读写自己）。成员增删改要求 owner 或 manager |
| 函数 | `private.is_studio_member`、`private.has_studio_role`、`private.current_user_email`、`private.handle_new_user`（会建工作室）、`public.accept_studio_invite`（SECURITY DEFINER；anon 也有执行权，但函数开头就拒绝未登录调用） |
| 触发器 | `auth.users.on_auth_user_created → private.handle_new_user` |
| 迁移 | studios_members part1–4 已执行；r82 两个迁移在 2026-11-24 执行 |
| studio_id 空值 | locations 为 0，green_bean_lots 为 0 |

## 风险（顺带发现，不属于重复问题）

- **R1（高，就是上面第 2 点）**：受邀人会自带一个空工作室，业务读写落到他自己的工作室，而不是邀请他的工作室。
- R2（中）：RLS 允许 manager 修改**任何**成员行，包括把老板降级、把别人或自己升成老板。界面隐藏了这个操作，但直接调接口就能做到，PATCH 接口本身不检查。
- R3（低）：`accept_studio_invite` 遇到已有成员时会直接覆盖角色（`on conflict ... set role = excluded.role`）。如果老板接受了一个发给自己工作室的邀请，就会被降级。
- R4（低）：烘豆师或只读成员调用同步心跳时，`last_active_at` 不会更新，成员页上显示的「最后活跃」不准。

## 建议的合并方案

| # | 动作 | 保留 / 合并 / 删除 | 风险 | 工作量 |
|---|---|---|---|---|
| 1 | 修 R1：注册时**不再无条件**建工作室。带邀请令牌注册的不建，或者接受邀请时把自动建的空工作室删掉或停用。另外加一个「当前工作室」选择：用 `profiles.current_studio_id` 或 cookie，5 处查询统一改用它 | 改触发器 + 新迁移；抽一个公共函数 `getActiveMembership()` 替代 5 处重复查询 | 中（要改触发器，需要迁移和备份） | 1–2 天 |
| 2 | 把「工作室」和「成员」合并成一个设置页：上面是工作室信息（名字可改，只有 owner 能改），下面是成员和邀请，同步做成一个标签页或保留单独入口。菜单只留一项「工作室与成员」，`/settings/studio/members` 重定向过去 | 合并界面；删掉菜单里重复的那一项 | 低 | 0.5 天 |
| 3 | 欢迎页「创建或加入工作室」改成实际能做的事（改名、邀请），或者删掉这一项 | 修改文案 | 低 | 0.5 小时 |
| 4 | 删除 `profiles.studio_name`，或者明确只在注册时用一次。代码里已经没有读取它的地方 | 保留 `studios.name` | 低（要迁移；SQLite schema 也要同步改） | 0.5 天 |
| 5 | 成员角色变更改成走 RPC 或在 PATCH 里检查：manager 不能改 owner 那一行，也不能授予 owner；老板转让单独做 | 加强校验 | 低 | 0.5 天 |
| 6 | `accept_studio_invite` 遇到已是成员的人不降级（只升不降，或直接报「已是成员」） | 新迁移 | 低 | 1 小时 |
| 7 | 门店阶段：`staff` 按 v3.x 加进 `studio_members.role` 约束、`StudioRole`、`INVITEABLE_ROLES`，**不要**新建员工表；`staff_member_id` 外键指向 `studio_members.id` | 保持一套成员 | 低 | 已在门店计划内 |
| 8 | （可选）`operator_name`/`cupper_name` 以后加 `*_member_id` 关联成员，保留文本字段兼容旧数据 | 以后再做 | 低 | 以后 |
| 9 | `owner_id` → `studio_id`：等本地 SQLite 也有 studio_id 以后再删 `owner_id` 和 `pickDataOwnerId`；现在不要动 | 保留过渡设计 | 高（全表） | 放到 P0 以后 |
| 10 | 演示成员名单：保留，但只在本地模式显示，并明确标出「演示，不会保存」（现在已经有 DemoBadge） | 保留 | 低 | — |

## 需要用户决定的事

1. **一个账号能不能属于多个工作室？** 如果不能：受邀人就不该自动建工作室，接受邀请时应该先清理掉自动建的那个。如果能：需要做「切换工作室」功能。
2. 「工作室」和「成员」要不要合并成一个菜单项？
3. 是否允许 manager 修改老板或授予老板？老板转让要不要单独的流程？
4. `profiles.studio_name` 要不要删？
5. 门店店员是否确认用同一套成员和角色（第 5 个角色 `staff`），不单独做员工账号或 PIN 登录？
