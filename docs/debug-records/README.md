# 调试记录

本目录只归档已脱敏的调试与验收记录，不代替执行结果。

| 归档日期（北京时间） | 记录 | 最终结论 | 主报告 |
| --- | --- | --- | --- |
| 2026-11-25 | [M0 人工验收](2026-11-25-m0/) | **BLOCKED** | [M0-COMPLETION-REPORT.md](2026-11-25-m0/M0-COMPLETION-REPORT.md) |

## 2026-11-25 M0

来源是附件脱敏包，zip SHA-256 为 `57dc4da2fce311ef86ba736acc45d1068ccc3076db5589c5c606cd31c7b190fc`。本次只归档，没有重跑测试、恢复或写入。

报告原文的结论保持不变：

- 最终 **M0 = BLOCKED**。完整验收证据不足，不是认定环境或恢复全部失败。
- 历史 M0「六项全部通过」已由该报告纠正，不作为本次结论。
- H1 的修复、回滚或测试结果不是 M0 验收依据。
- `backup-redacted/` 是脱敏副本，不是原始备份。
- 包内脚本与 SQL 只作历史证据，归档时未执行。

`evidence/current/github-migration-directory.json` 与 `evidence/current/github-migration-directory-raw.txt` 的 GitHub raw `download_url` 含查询参数 `token`（凭据）。这两份文件未提交。`SHA256SUMS` 仍保留它们的路径与校验值，校验值本身不是凭据；对这两项核对时会显示缺失，这是归档时的主动排除。
