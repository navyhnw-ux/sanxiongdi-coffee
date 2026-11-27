# test-logs（M0）

| 文件 | 内容 | 类型 |
|---|---|---|
| staging-apply.log | 17 条迁移 + 1 个环境对齐脚本对 Staging 的执行日志（目标 ref、文件 md5、结果） | 已运行 |
| staging-login-visibility.log | 8 个合成用户密码登录（全部 200）、错误密码 400、各用户可见 studios/suppliers；anon 访问 | 已运行 |
| seed_synthetic.template.sql | 合成数据脚本（密码为占位符，真实运行值不入库） | 已运行（模板） |

## 合成数据（已运行）

- Tenant A → Workspace「Synthetic Tenant A 工作室」：owner / manager / roaster / viewer 各 1（`a.*@staging.threebro.test`）。
- Tenant B → Workspace「Synthetic Tenant B 工作室」：同上（`b.*@staging.threebro.test`）。
- 每个 Workspace 1 条合成供应商、1 条合成生豆档案。
- 注意：现阶段数据库没有 `tenants` 表（ADR-001 的 M1 才建），“Tenant A/B”此处只是标签，等同各自 studio。
- **staff 角色不存在**（`studio_members_role_check` 只允许 owner/manager/roaster/viewer），按指令未新建，记为「待 H1/后续」。
- 复现既有缺陷：`handle_new_user` 触发器给每个新用户自动建一个「三兄弟工作室」并设为 owner，所以 6 个非 owner 成员各多了一个空工作室（studios 共 8 行、studio_members 14 行）。这是 P-05 / R-08 所述问题的现场证据，未修改。

## 登录与可见性观察（已运行，非 H1 对抗测试）

- A 组 4 人只看到 A 的供应商，B 组只看到 B 的；非 owner 成员还看到自己被自动创建的空工作室。
- anon：studios 返回 `[]`；suppliers 返回 401 / 42501 permission denied（anon 无表权限）。
- 这些只是“能登录 + 基本隔离可观察”的冒烟结果，**不等于** RLS 对抗测试通过；正式 A/B 对抗测试属 H1/M7。

## 未运行

- Vitest / `tsc --noEmit`：本轮只新增文档与证据，未改代码；本工作副本无 node_modules，**未运行**。
