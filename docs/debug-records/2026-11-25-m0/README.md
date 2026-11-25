# M0 人工验收交付包（2026-11-25，北京时间）

**结论 BLOCKED，等待人工重验。先读 M0-COMPLETION-REPORT.md。**

- MIGRATIONS.md：Staging 17 条与 Git main 12 文件的只读核对。整改方案在 MIGRATION-REMEDIATION-PLAN.md，尚未执行。
- ENVIRONMENT.md：变量名称与静态引用。核验方案在 STAGING-ENV-VERIFICATION-PLAN.md，尚未执行；已部署 Staging 是否存在仍未取得。
- STAGING-CREATED-AT-REVIEW.md：创建时间差异未解决。
- RESTORE-REVIEW.md：恢复边界。23/23 不能代替全表结构、权限和服务。
- EXCLUSIONS.json：两份含 download_url token 的文件，只有路径和原因。
- FILE-TREE.txt / MANIFEST.json / SHA256SUMS：最终交付清单。树清单不含哈希；MANIFEST 不含自身和 SHA256SUMS；SHA256SUMS 含 MANIFEST、不含自身。
- evidence/current：上午只读材料，不含已排除的两份目录文件。
- evidence/historical-m0：历史材料原样副本。旧「全通过」不被本次背书。
- backup-redacted：脱敏副本，**不是原始备份**。

原始备份含 bcrypt，只留受控本地路径和文件 SHA，不公开原件或哈希内容。本目录不包含 private、实际 `.env`、生产备份原件。

历史输入 zip SHA-256 `57dc4da2fce311ef86ba736acc45d1068ccc3076db5589c5c606cd31c7b190fc` 只标记修订前的输入（136 个成员，当时校验清单 135 行且含后来排除的两份文件）。**它不是本次安全交付版本。** 最终数字：内容文件 140，MANIFEST 141 条，SHA256SUMS 142 行，目录内文件 143。历史验收 zip 的身份见 HISTORICAL-ZIP-IDENTITY.md，它不是上面这个输入 zip。
