# Staging 备份与恢复演练（M0 / 任务 0.2）— 已运行

## 方式

| 项 | 内容 |
|---|---|
| 备份源 | Staging `dcxnzyylpzjnalqdpwpt`（合成数据，无生产数据） |
| 备份方式 | **MCP 逻辑备份**（无数据库直连密码，不能用 pg_dump）：① schema = 按生产顺序的 17 条迁移 SQL + 1 个环境对齐脚本（共 18 个文件，即 Staging 实际执行的全部 DDL）；② data = 每张 public 表与合成 auth.users / auth.identities 行的 JSON（`query-backup_data.sql`，只读）；③ source_counts = 备份时刻对象计数 + 定义哈希 + 行数（`query-verify_counts.sql`） |
| 备份时间 | 2026-11-24 18:14:27（UTC+8） |
| 备份文件 | box 本地 `/workspace/threebro/m0/backup/staging-20261124-181427.tar`（286,720 字节；含合成用户 bcrypt 哈希，故不入仓库） |
| SHA-256（tar） | `846113be23e27944a14dce285d89866a8485deebc3b481170d87b8c16586cf21` |
| 包内逐文件 SHA-256 | `MANIFEST.sha256`（恢复前 `sha256sum -c` 通过） |
| 工具版本 | Supabase MCP（execute_sql）；本地 PostgreSQL 17.12 (Debian 17.12-0+deb13u1) `initdb`/`postgres`/`psql`；Python 3.13 |
| 恢复目标 | **box 本地新建的空 PostgreSQL 17.12 集群**（`initdb` 新目录、端口 55432、仅 unix socket），数据库 `restore_target`，恢复前 public 对象数 = 0 |
| 恢复命令 | 见 `RESTORE.md`：prelude 桩 → 18 个 schema 文件逐个 `psql -v ON_ERROR_STOP=1 -1 -f` → `load_data.py` 生成 data.sql，`session_replication_role=replica` 下单事务载入 → `verify_counts.sql` |

## 结果

- 18 个 schema 文件全部成功（ON_ERROR_STOP，服务器日志 0 条 ERROR）。
- 对象与行数比对：**23/23 项一致**（`source_counts.json` vs `restored_counts.txt`）：tables 54、views 1、columns 581、constraints 269、indexes 228、policies 205、public+private 函数 29、public 触发器 4、auth.users 触发器 1、RLS 开启 54；列/约束/索引/策略/函数定义 5 个 md5 全一致；行数 auth.users 8、auth.identities 8、profiles 8、studios 8、studio_members 14、locations 8、suppliers 2、green_bean_profiles 2。
- 行内容逐表 JSON 完全一致：8/8 张非空表（`row_content_check.txt`，统一 UTC 时区比较）。

结论：**备份恢复演练通过**（已运行）。

## 局限（必须知悉）

1. 不是 pg_dump，也不是 Supabase 平台备份/PITR；恢复目标是**普通 Postgres + 最小桩**（anon/authenticated/service_role 角色、auth.users/identities 简化表、auth.uid()/auth.jwt() 桩、extensions.pgcrypto），不是 Supabase 项目。Auth（GoTrue）、PostgREST、Storage、Realtime 的行为、auth 其余表（sessions、refresh_tokens 等）**未覆盖**。
2. 授权（GRANT）在本地由 default privileges 近似，未逐条比对 798 条表授权；函数 ACL 也未比对（指纹比对中已证明 Staging 与生产一致，但恢复副本未验）。
3. schema 是“重放迁移”而非“导出当前定义”；若将来有人绕过迁移直接改 Staging，需改用 pg_dump（需数据库密码，属需另行提供的凭据）。
4. 演练恢复到本地，未演练“恢复到另一 Supabase 项目”（需新项目；Free 组织项目数有限，按指令未建）。
5. 本地恢复集群在演练后已停止；数据目录 `/workspace/threebro/m0/pgdata-restore` 仍在 box 上，可删除。
