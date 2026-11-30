# H1 Staging 安全演练报告

日期：2026-11-24（UTC+8）；所有结论来源类型如下标注。

## 结论

**数据库子项完成；H1 整体未通过，禁止进入多租户 PoC 或生产。**

- 〔已运行〕唯一远程写目标：`dcxnzyylpzjnalqdpwpt`（threebro-coffee-staging，Free，ap-southeast-1，PG 17.12）。本轮没有任何生产项目调用，没有改仓库，没有 commit/push/部署，没有付费。
- 〔已运行〕S1/S2/S4/S6/S7/S13 数据库修复后，**79 个用例全部满足预期**；修前相同安全目标 47 PASS / 32 FAIL（32 是测试断言数，不是漏洞数量）。回滚后相同用例恢复到修前结果，再应用后 79/79 PASS。
- 〔已运行〕28 个 SECURITY DEFINER（原 26 + 新 2 个触发器函数）均无 anon EXECUTE；未来 postgres 创建的 public/private 函数 PUBLIC/anon/authenticated 默认 EXECUTE 均为 false（事务探针验证）。
- 〔已运行〕8 个已有合成账号经 Auth HTTP API 登录全部 200；各组只能读本组供应商；anon 读幂等表 HTTP 401 / SQLSTATE 42501。
- 〔阻塞〕S12：当前已连接 Supabase MCP 无受支持的 Auth 配置读写工具；Security Advisor 当前明确返回 `auth_leaked_password_protection` WARN。**未开启、未核验开关、未测试泄露密码拒绝，不记通过。** 未走内部 API / 浏览器 / 付费操作。
- 〔未运行〕Vitest、tsc、Web 关键流程由仓库云开发后续验证。本轮 SQL/REST 冒烟不能代替 Web 验收。staff 不存在，未新增、未覆盖。

## 一、范围与备份

〔静态审查〕已从头读完 `/workspace/threebro/m0/brief.md`，仅执行 B4 H1；遵守 B1/B9/C。未执行 S3、注册触发器改造、Tenant/Workspace 结构、ensure_rls 仓库决策（Q2）、12→17 历史对齐（Q3）或 migration repair（Q4）。

〔已运行〕先验证 M0 备份包：`/workspace/threebro/m0/backup/staging-20261124-181427.tar` SHA-256 为 `846113be23e27944a14dce285d89866a8485deebc3b481170d87b8c16586cf21`，包内 manifest 检查通过；M0 恢复演练已有证据。

〔已运行〕变更前额外采集：29 个函数完整定义/owner/search_path/grants、205 条 RLS 策略、default ACL、表 ACL、触发器、全部 public 表与合成 auth 行。结构放 `snapshots/`，含合成密码哈希的行备份只在权限 700 的 `private/`，不交付仓库。定义与快照 SHA-256 见 `snapshots/SHA256SUMS`。

## 二、逐项结果

| 项 | 修前事实（已运行） | 最小修复 | 修后及合法路径（已运行） | 状态 |
|---|---|---|---|---|
| S1 | A.viewer 可给自己插入 B 的 owner 成员 | 删除 INSERT policy 的“self + owner”放行分支 | 跨工作室自插被拒；匹配邮箱的合法邀请接受成功 | DB 通过 |
| S2 | 受邀人可延长过期、清撤销、改 studio_id/token 等；管理者能换 email/token 绑定 | UPDATE policy 限 owner/manager；BEFORE trigger 冻结 id/studio_id/email/token_hash/invited_by/role/created_at | 受邀人各类篡改拒绝/0 行；管理者换绑定拒绝；owner/manager 建邀请、撤销邀请仍成功 | DB 通过 |
| S4 | 26 个 SECDEF 中 22 个 anon 有 EXECUTE；private schema USAGE 可另挡住直调，不等于授权已收紧 | 仅 public/private SECDEF 撤 PUBLIC/anon EXECUTE；保留显式 authenticated 依赖；postgres 新函数全局 PUBLIC 及 public/private 自动授予默认收紧 | 全部 28 个 SECDEF anon_exec=false；26 个原 SECDEF 逐个实际 anon 调用被权限拒绝；postgres 新函数探针默认 deny；合法 RLS/RPC/注册触发器定义不改 | DB 通过（作用域限定 postgres 创建的业务函数） |
| S6 | manager 可降级/移除/删除 owner、把自己改 owner；接受低权限邀请会覆盖已有 owner | 窄范围成员变更 trigger：非 owner 不得操作 owner 行/授予 owner；成员 identity 绑定不可换；accept RPC 保留已有较高角色并返回实际角色 | manager 攻击拒绝；owner/manager 管非 owner 正常；已有 owner 接受 viewer 邀请仍为 owner；重复使用已接受 token 拒绝 | DB 通过；Web/PATCH 语义待云开发 |
| S7 | anon 有幂等表 SELECT，RLS 虽返回空仍非权限拒绝 | 只撤 anon SELECT，不改 authenticated/service_role、RLS 或库存表 | anon SQL 权限拒绝，REST 401/42501；owner/manager/roaster 入库 RPC 及同 key 第二次调用成功（空明细合成单据、全部回滚） | DB 通过 |
| S13 | auth.users.email=NULL 时绕过邮箱校验 | RPC 要求双方 trim 后邮箱非空且大小写不敏感匹配 | NULL/空白/不匹配拒绝；匹配成功；expired/revoked/used token 拒绝 | DB 通过 |
| S12 | Advisor 报泄露密码保护未开 | 无受支持 Auth 配置工具，未修改 | 开关前后证据/泄露密码拒绝测试均未取得 | 阻塞，未通过 |

**重要兼容信息（静态审查）**：当前邀请表 CHECK 只接受 manager/roaster/viewer，不接受 owner（更不接受 staff）。首次测试夹具错误地包含 owner 邀请，被 23514 拒绝，事务未落盘；随后按真实约束改为现有三角色夹具。未为了测试改约束。角色层级比较只用于 S6“已有较高角色不得被邀请降低”，未改变权限模块或业务计算规则。

## 三、测试方法与覆盖边界

- 〔已运行〕`sql/h1-tests.sql`：BEGIN → 合成邀请/空明细入库单 → 每个用例设置数据库角色 authenticated/anon 与合成 JWT claims → 子事务捕获 SQLSTATE/行数并回滚 → 最终整个测试事务 ROLLBACK。用例含全部原 26 个 SECDEF 的 anon 调用、A/B×4 角色读隔离、owner/manager 的合法管理、manager 越权、roaster/viewer 写限制、合法邀请及 NULL 邮箱、过期/撤销/重复接受、幂等 RPC。
- 〔已运行〕79/79 是 **SQL 数据库安全断言**。`tests-matrix.md` 含每条修前/修后/回滚/最终结果及消息；原始 JSON 完整保留，不只存摘要。
- 〔已运行〕入库 RPC 夹具为没有明细行的临时合成 draft 单（仅验证认证/授权与幂等表访问依赖，不代表真实库存正确性验收）。事务回滚，无业务残留。没有更改库存/配方/烘焙逻辑。
- 〔已运行〕变更前后 56 张备份表（54 public + auth.users/identities）58 行内容完全相同，`logs/data-preserved.json`。之后 Auth API 登录会正常产生 sessions/更新登录时间，**此正常 Auth 服务副作用不属于上面的数据保全断言**，也没有将这些令牌/密码写入日志。
- 〔未运行〕staff；完整库存交易/并发一致性；Vitest/tsc；Web UI 流程；设备。不得把既有 M0 或旧审计的测试结果移用为本轮结果。

## 四、回滚演练（已运行）

1. 初次 apply → 79/79 PASS → rollback v1 → 比较发现 6 个 private 函数原 ACL=NULL（隐式 PUBLIC EXECUTE）未恢复。
2. **暂停再次前进**，补回这些隐式默认权限；比对变为 0 差异。没有修改 pg_catalog 或 schema_migrations。
3. 修正最终 `h1-rollback.sql`，再完整演练 apply → 独立运行修正版 rollback → 316 个对象状态（函数定义/权限/owner/search_path、RLS、默认授权、表权限、触发器）规范化比较 **0 差异**（`logs/rollback-v2-compare.json`）。规范化仅处理 ACL 项顺序和 NULL 默认 ACL 与显式同义 ACL，非忽略实际权限差异。
4. 最后再次 apply → 最终 79/79 PASS。Staging 现在停在修复后的状态。

初次回滚缺陷已如实保存（`snapshots/rollback-v1-diagnostic.sql`、`snapshots/state-rollback.json`）；云开发只可使用 `sql/h1-rollback.sql`，不要使用诊断旧稿。没有靠缩小比较范围“通过”回滚。

## 五、Security Advisor 与权限例外（已运行）

| finding | 修前 | 修后 | 处理 |
|---|---|---|---|
| anon_security_definer_function_executable | WARN | 消失 | S4 达成 |
| authenticated_security_definer_function_executable | WARN | WARN | 有意保留的 authenticated RPC/策略辅助函数（最小兼容授权），详见 `security-definer-matrix.md`；不是忽略匿名权限 |
| rls_enabled_no_policy（studio_rpc_idempotency） | INFO | INFO | 原设计为 definer RPC 访问，RLS 开但无普通用户策略；S7 不给普通用户加读策略 |
| auth_leaked_password_protection | WARN | WARN | S12 阻塞；不伪称已启用 |

文档依据（通过 Supabase `search_docs` 查询）：
- https://supabase.com/docs/guides/api/securing-your-api （grants 和 RLS 两层；PUBLIC EXECUTE 默认权限）
- search_docs 返回的函数安全与 anon_security_definer lint 指导（撤 anon **及 PUBLIC**，固定 search_path，复核 owner）。

所有 SECDEF owner/search_path/ACL 都在 `security-definer-matrix.md` / `snapshots/state-final.json`。业务函数固定空 search_path；平台 rls_auto_enable 固定 pg_catalog；新增守卫在 private schema、空 search_path、owner postgres、无客户端 EXECUTE。

## 六、剩余依赖与审批门槛

1. **S12 控制台**：由父代理安排用户核对/开启 Staging 泄露密码保护并提供开关前后证据；若要求付费，停止请求费用审批。需实际泄露/弱密码拒绝测试，不能把 Advisor 没报当开关证明。
2. **云开发集成**：按 `CLOUD-INTEGRATION.md` 集成 SQL 与服务端成员 PATCH 最小防御，跑 Vitest/tsc/Web 回归。当前 PATCH 对 0 行 update 仍返回成功，属于既有 API 表达问题，不是本次数据库绕过；本地未改代码。
3. **角色/权限设计**：不新增 staff；owner 转让/最后一个 owner 保护等仍属待决策，不在本 H1 偷加。
4. 整体 H1 只有在上述补齐、产品审核通过后才能验收；**没有进入多租户 PoC，也没有生产执行授权**。
