# M0 备份与恢复证据复核（不重跑）

## 零、演练边界（2026-11-25 文档修订，没有新执行）

原始备份含 8 条合成账号 bcrypt，只保留受控本地路径和文件 SHA-256。不公开原件，不公开哈希字段的内容。`backup-redacted/` 是删掉这些字段后的脱敏副本，**不是原始备份**，不能当作原件或完整 Auth 备份。

| 类别 | 有什么 | 不能当成什么 |
|---|---|---|
| 已执行·历史 M0 | 逻辑导出、本地空库重放、服务器 18:14:54.195–18:15:31.423 的生命周期摘录、`source_counts` 与 `restored_counts`、`row_content_check.txt` 的 8 张非空表结果 | 不是 pg_dump/PITR，不是完整 Supabase 项目恢复，不是逐命令计时 |
| 已执行·2026-11-25 只读复核 | 原件 SHA 重算、原 Manifest 24/24、本目录内 23/23 键值文件复算 | 没有连接数据库，没有再恢复 |
| 静态审查 | 脚本覆盖 17 段迁移加 1 段环境对齐；48 张空表在全表 JSON 里；verify 过滤掉 0 行表；装载时关闭了触发器/外键检查 | 不证明权限、角色、Auth 服务、Storage、Realtime |
| 未执行 | 这次修订以及 2026-11-25 复核都没有重跑恢复、登录或写入 | 不能补一条「已重新通过」 |
| 未取得 | 恢复命令的准确开始/结束、逐命令 stdout/stderr/退出码、初始失败的独立原始日志、全量 grants/角色/Auth 服务对照 | 不能事后编造 |

23/23 只是留存计数键一致。它不能代替全部表结构、权限或服务恢复。缺时间和错误原始链，就不补写。

下文各节是复核时已写下的明细，口径不变。

## 一、原始备份

- [已执行·本轮本地检查] 原件：`/workspace/threebro/m0/backup/staging-20261124-181427.tar`；286,720 字节。
- SHA-256：`846113be23e27944a14dce285d89866a8485deebc3b481170d87b8c16586cf21`。原件未改。
- 原始目录：`/workspace/threebro/m0/backup/staging-20261124-181427/`。
- 原始 Manifest：目录内 `MANIFEST.sha256`，24 个文件；本轮按文件重新哈希，24/24 匹配（`evidence/original-manifest-verification.json`）。原始 Manifest 已作为安全文本附入历史证据及脱敏副本参考文件。
- [已执行·安全扫描] 原件含 **8 个合成 Auth 用户的 encrypted_password / bcrypt 哈希**。这是认证材料，不公开打包、不展示值；原件仅保留 box 本地。扫描结论见 `evidence/original-backup-safety-scan.json`。
- 另交 `backup-redacted/staging-20261124-181427.REDACTED.tar`：删除8个字段；**不是原始备份**、不是可证明完整Auth恢复的输入，使用独立 Manifest/SHA。变更清单 `backup-redacted/REDACTIONS.json`。本轮未用此副本恢复。

## 二、覆盖范围与缺口

| 范围 | 实际备份内容 | 未覆盖 / 不能据此证明 |
|---|---|---|
| 业务 schema | 当时执行的17段SQL + 1个Staging环境对齐SQL（重放脚本） | 不是 pg_dump 当前全量定义；依赖“未另行手改”前提，不能捕获未来未记入脚本的对象 |
| public 行数据 | 54 张表 JSON（仅合成数据），含8个工作室、14成员、8库位、2供应商、2生豆档案等 | 全表备份中48个表为空；没有额外导出到独立Supabase项目 |
| Auth | auth.users 选定字段8行、auth.identities 选定字段8行 | 不是Auth全部27表，不含sessions/refresh_tokens等；GoTrue认证服务、邮件配置、注册策略未备份恢复 |
| RLS/函数/视图/触发器 | 脚本内的205条策略、29个public/private函数、1视图等；另有历史定义快照 | 本地只比对象数与部分定义哈希；权限/owner等未全量恢复比对 |
| GRANT / 角色 | 本地 prelude 近似建 anon/authenticated/service_role/authenticator、默认权限 | 未逐条核验原798条表权限及函数ACL；不是云平台完整角色/默认权限恢复 |
| Storage | 历史元数据bucket/object/policy均0 | 没有Storage服务/文件恢复验证，不能证明未来有文件时能恢复 |
| 平台 / 备份能力 | 普通Postgres上的一次逻辑重放 | 不是PITR、不是Supabase平台备份恢复，不验证Realtime等托管服务 |

[已执行·历史M0] 源 Staging Postgres 17.12（aarch64）；恢复目标 box 本地 PostgreSQL 17.12（x86_64），小版本相同、架构不同，使用最小Supabase兼容桩。工具：`initdb` / `postgres` / `psql` 17.12 (Debian 17.12-0+deb13u1)、Python3.13、MCP只读逻辑导出；没有使用pg_dump（当时虽已安装客户端，但没有Staging直连凭据）。

## 三、开始/结束时间：只记录能证明的事实（北京时间 UTC+8）

| 事件 | 时间 | 证据与性质 |
|---|---|---|
| 备份目录标记 | 2026-11-24 18:14:27 | 文件/目录命名，非可信完整计时日志 |
| 原tar最后写入时间 | 见 original-artifact-index.json | 文件mtime，不等于备份事务起止 |
| 本地恢复集群启动 | 2026-11-24 18:14:54.195 | 服务器原始日志摘录 |
| 可以接受连接 | 2026-11-24 18:14:54.203 | 同上 |
| 收到关库请求 | 2026-11-24 18:15:31.374 | 同上 |
| 本地集群完全关闭 | 2026-11-24 18:15:31.423 | 同上 |
| 恢复命令准确开始 / 结束 | **未记录，无法提供** | 服务器生命周期不能冒充恢复命令实际起止；不以mtime补时间 |

原日志 `/tmp/pgr.log` 后来混有 H1 再启动；交付的 `local-postgres-M0-lifecycle-extract.log` 只保留11-24 18:14–18:15的原行，并明确是摘录。没有把18:45以后H1记录纳入M0。

## 四、恢复结果与一致性

- [已执行·历史M0] 留存 `RESTORE.md` / `restore_prelude.sql` / `load_data.py` / `source_counts.json` / `restored_counts.txt` / `row_content_check.txt`。历史记录称恢复前 public 对象0，之后按18个schema脚本和JSON数据恢复；但“恢复前0”的原始psql stdout未独立留存，仅在当时执行记录中出现。
- [已执行·本轮本地复算] 23/23 留存键值完全一致，见 `evidence/restore-existing-counts-recheck.json`。这只是重新比较文件，**本轮没连接本地数据库、没启动服务、没恢复**。
- 对象数：54表、1视图、581列、269约束、228索引、205策略、29函数、public触发器4、auth.users触发器1、RLS开启54。
- 定义哈希：列、约束、索引、策略、函数定义5类MD5一致（保留原文件值）。未含全量grants、角色、全部Auth对象等。
- 非空行数：auth.users8、auth.identities8、profiles8、studios8、studio_members14、locations8、suppliers2、green_bean_profiles2。
- [已执行·历史M0留存输出] `row_content_check.txt` 记8张非空表逐行JSON内容一致。它是结果输出，不是完整恢复后行快照；本轮未独立复算每行内容。
- **口径限制**：verify_counts.sql 最后过滤掉0行表，故23键比较不等于已留存全部54表逐表0行校验；装载用 session_replication_role=replica 关闭触发器/FK检查，缺独立恢复后关系完整性验证记录。不能声称完整数据库/权限/认证服务恢复全部通过。

## 五、M0 失败与修正记录（不掺H1）

| 过程 | 已知事实 | 原始证据完整度 |
|---|---|---|
| 新Staging首次查询迁移表 | 创建首条迁移前不存在supabase_migrations，42P01；改成查询public表数和auth用户数 | 来自M0执行对话，未独立保存原始错误文件；不是本轮重跑 |
| 安装本地Postgres | 首次安装无候选包/权限提示，更新apt索引后成功安装17.12 | 初始错误日志已被后续安装输出覆盖；不能给完整原始错误链 |
| 长MCP结果解析 | 初次直接解析截断结果触发JSONDecodeError，后读取工具指向的完整文本；最终17段MD5匹配 | 解析脚本与最终元数据在历史材料；完整每次失败stdout未归档 |
| 恢复后JSON比较 | 最初本地Asia/Shanghai与源UTC导致文本不一致；后以UTC比较；中间取末行解析出现Extra data，再改为整体解析 | 最终row_content_check留存；前两次错误仅在原执行对话，未有独立本地原始日志 |
| 数据库恢复执行本身 | M0时段服务器日志未出现ERROR；计数与最终比较相符 | 缺逐命令完整stdout/stderr/exit-code；原shell管道未设pipefail，不能仅凭管道退出0证明所有psql执行无错 |

因此，有限范围的恢复成功有可复核材料；**“完整且带精确计时、失败原始链路、全量对象/权限验证”的验收证据不足**。本轮不补做测试，不补造日志。

## 六、脱敏tar独立校验

- 文件：backup-redacted/staging-20261124-181427.REDACTED.tar
- SHA-256：`c34347e16718b617635eac95917918cfb49ed123835336573f42261cc6f95adc`
- 该值只校验脱敏副本，不对应原件。
