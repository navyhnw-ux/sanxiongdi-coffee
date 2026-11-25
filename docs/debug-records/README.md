# 调试记录

本目录只归档已脱敏的调试与验收记录，不代替执行结果。本文件在 `2026-11-25-m0/` 的校验清单之外。

| 归档日期（北京时间） | 记录 | 最终结论 | 主报告 |
| --- | --- | --- | --- |
| 2026-11-25 | [M0 人工验收](2026-11-25-m0/) | **BLOCKED**，等待人工重验 | [M0-COMPLETION-REPORT.md](2026-11-25-m0/M0-COMPLETION-REPORT.md) |

## 2026-11-25 M0

- 最终 **M0 = BLOCKED**。完整验收证据不足，不是认定环境或恢复全部失败。
- 历史「六项全部通过」已由报告纠正。H1 结果不是 M0 验收依据。
- 这次文档修订补上了最终清单，并写了创建时间复核、恢复边界、迁移方案和环境变量方案。创建时间仍未解决；三份方案都尚未执行。
- `backup-redacted/` 是脱敏副本，不是原始备份。
- 历史输入 zip SHA-256 `57dc4da2fce311ef86ba736acc45d1068ccc3076db5589c5c606cd31c7b190fc` 只标记修订前的输入，不是本次安全交付。
- 已从最终清单移除：`evidence/current/github-migration-directory.json`、`evidence/current/github-migration-directory-raw.txt`。原因见 [EXCLUSIONS.json](2026-11-25-m0/EXCLUSIONS.json)，其中没有凭据值。
- 历史验收 zip 的身份见 [HISTORICAL-ZIP-IDENTITY.md](2026-11-25-m0/HISTORICAL-ZIP-IDENTITY.md)。它不是上面的输入 zip。索引不提供该 zip 的下载链接。

清单与方案：

- [MANIFEST.json](2026-11-25-m0/MANIFEST.json)、[SHA256SUMS](2026-11-25-m0/SHA256SUMS)、[FILE-TREE.txt](2026-11-25-m0/FILE-TREE.txt)
- [创建时间](2026-11-25-m0/STAGING-CREATED-AT-REVIEW.md)
- [迁移方案](2026-11-25-m0/MIGRATION-REMEDIATION-PLAN.md)
- [环境变量方案](2026-11-25-m0/STAGING-ENV-VERIFICATION-PLAN.md)
