# H1 交付目录

- `REPORT.md`：总报告与逐项状态（S12 阻塞，H1 整体未验收）。
- `CLOUD-INTEGRATION.md`：云开发集成说明与最小 API 差异、待跑检查。
- `tests-matrix.md`：79 用例修前/修后/回滚/最终逐条矩阵。
- `security-definer-matrix.md`：28 个 SECDEF 的 owner/search_path/权限与例外理由。
- `sql/h1-apply.sql`：最终变更脚本（Staging-only，未入仓库迁移）。
- `sql/h1-rollback.sql`：修正版、已独立演练的完整回滚脚本。
- `sql/h1-tests.sql`：合成夹具 SQL/RLS 测试，全部事务回滚。
- `sql/new-function-default-deny.sql`：默认权限探针（事务回滚）。
- `sql/state.sql`、`sql/inspect-functions.sql`、`sql/fingerprint.sql`：只读审查查询。
- `sql/rollback-completion.sql`：初次回滚缺陷修补过程，留作证据，非最终部署稿。
- `logs/`：完整测试 JSON、HTTP Auth/REST 冒烟、Advisor 前后、回滚比较、数据保全、执行台账、执行回执、测试工具修正说明。
- `snapshots/`：前后与回滚结构/ACL/定义哈希、测试清单、SHA256SUMS。
- `compare.py`、`save_tool.py`、`build_patch.py`、`build_tests.py`：可复核的生成/比较脚本（不含密钥）。
- `auth_api_smoke.py`：HTTP 登录/可见性冒烟脚本，只从 M0 私有目录读合成凭据，不打印令牌。
- **`private/` 不进入交付包/仓库**：合成行备份含密码哈希，已限权；其他公开文件不含实际密钥或令牌。
