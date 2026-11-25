# 本轮调用边界与历史日志说明

日期：2026-11-25，北京时间（UTC+8）。

## 本轮远端调用（全部读取）

| 服务 | 工具/目标 | 内容 |
|---|---|---|
| Supabase | get_project(dcxnzyylpzjnalqdpwpt) | 项目身份/创建字段/版本 |
| Supabase | list_migrations(dcxnzyylpzjnalqdpwpt) | 当前17条列表 |
| Supabase | execute_sql SELECT，project_id固定Staging | 迁移statements长度/MD5 |
| Supabase | execute_sql SELECT，project_id固定Staging | 当前对象计数与H1对象存在性，未运行安全测试 |
| Supabase | execute_sql SELECT，project_id固定Staging | 4个函数定义MD5，未改函数 |
| GitHub | get_branch(navyhnw-ux/sanxiongdi-coffee, main) | commit/tree |
| GitHub | get_file_contents固定b5e2ad1 | migrations目录；.env.example；src/lib/supabase目录与env.ts/client.ts/server.ts |

- 生产项目调用：0（没有生产SELECT，更没有写入）。
- 数据库DDL/DML/apply_migration/db push/repair/Auth配置变更：0。
- 没有登录测试/造数/恢复/H1重跑/服务启动。
- 没有Git修改、commit、push、PR、合并或部署。
- 本地仅读取既有证据/现有迁移字节，写出新的报告与脱敏包；原件未改。没有读取任何进程秘密值。

## 历史日志的证据强度

M0 apply.log是在一批调用完成后按文件补记时间，不等于每条调用的原始服务端时间戳；其中确认目标ref与success的陈述，需与迁移历史/hash共同阅读。不能把它升级成全时段、全操作者审计证明。

旧M0文档与ZIP按原样保留；其中“全部通过”“所有写入绝不发生生产”等绝对表述不被本次重新认可。以M0-COMPLETION-REPORT.md的时点/范围限定为准。
