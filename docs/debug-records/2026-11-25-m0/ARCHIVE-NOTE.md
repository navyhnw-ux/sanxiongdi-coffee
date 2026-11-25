# 归档说明

本文件属于 2026-11-25（北京时间）的文档修订，并纳入最终 `MANIFEST.json` 与 `SHA256SUMS`。它不代替 M0 报告。

- 主报告：[M0-COMPLETION-REPORT.md](M0-COMPLETION-REPORT.md)。结论仍是 **M0 = BLOCKED**，等待人工重验。缺证据不是认定环境或恢复全部失败。
- 历史「六项全部通过」已由主报告纠正。H1 结果不是 M0 验收依据。
- 创建时间差异未解决：[STAGING-CREATED-AT-REVIEW.md](STAGING-CREATED-AT-REVIEW.md)。
- 恢复边界：[RESTORE-REVIEW.md](RESTORE-REVIEW.md)。`backup-redacted/` 不是原始备份。
- 未执行的方案：[MIGRATION-REMEDIATION-PLAN.md](MIGRATION-REMEDIATION-PLAN.md)、[STAGING-ENV-VERIFICATION-PLAN.md](STAGING-ENV-VERIFICATION-PLAN.md)。
- 排除：[EXCLUSIONS.json](EXCLUSIONS.json)。`evidence/current/github-migration-directory.json` 与 `evidence/current/github-migration-directory-raw.txt` 不在本目录，也不在最终校验清单中。原因是 download_url 的 token 查询参数。值未记录。

校验约定：

1. `FILE-TREE.txt` 只列内容文件的路径和字节数，不含自身、`MANIFEST.json`、`SHA256SUMS`，也不含哈希。
2. `MANIFEST.json` 列出内容文件和树清单的路径、字节数、SHA-256。它不列出自身，也不列出 `SHA256SUMS`。
3. `SHA256SUMS` 覆盖除自身以外的全部实际文件，包括 `MANIFEST.json`。因此 `sha256sum -c SHA256SUMS` 不应出现 missing。
4. 这样排列是为了避免文件把自己的哈希算进去。

最终枚举：内容文件 140，MANIFEST 141 条，SHA256SUMS 142 行，目录内文件 143。历史输入 zip 的 hash 不是这套清单的 hash。`evidence/historical-m0/m0-acceptance-docs.ORIGINAL.zip` 的身份和本轮扫描局限见 HISTORICAL-ZIP-IDENTITY.md；这里不提供该 zip 的下载链接。
