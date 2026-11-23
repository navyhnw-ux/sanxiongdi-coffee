# 本次变更摘要（供批准提交前审阅）

- 分支：`docs/unified-spec-v1`（从 `docs/store-ops-plan-v3` @ `6761172` 拉出）
- 范围：只新增文档。没有改 `src/`、`supabase/`、配置、锁文件。
- 推送：没有。没有开 PR。没有执行 migration。
- 工作区另外有 `npm ci` 产生的 `node_modules/`（gitignore），不进提交。
- 本地只读引用：`refs/audit/local/integration-ui-ai-v1` 等，来自 bundle fetch，不在本次提交里。

## 新增文件

| 文件 | 行数 | 对应交付 |
|------|------|----------|
| `docs/audit/PROJECT-AUDIT.md` | 196 | A 项目审计 |
| `docs/product/three-brothers-coffee-os-unified-development-spec-v1.0.md` | 513 | B 统一开发规格 |
| `docs/audit/feature-status-matrix.csv` | 61（含表头，60 条功能） | C |
| `docs/audit/feature-status-matrix.md` | 94 | C |
| `docs/audit/RISK-REGISTER.md` | 38 | D 代码与数据库风险 |
| `docs/audit/ROADMAP-P0-P4.md` | 88 | E 路线图 |
| `docs/audit/PHASE-TASKS.md` | 78 | F 任务、依赖、验收 |
| `docs/audit/DOC-CONFLICTS.md` | 39 | G 文档冲突 |
| `docs/audit/OPEN-QUESTIONS.md` | 52 | H 待确认问题 |
| `docs/audit/CHANGE-SUMMARY.md` | 35 | 变更摘要 |

合计约 1159 行（不含本文件）。全部为新增，没有修改已有文档。

## 副本

同名文件复制到 `/opt/cursor/artifacts/`，另有 git bundle 与 patch。

## 明确没做

- 未改业务规则、未改业务代码
- 未连接线上 Supabase，未跑 `20261116_r82_*.sql`
- 未合并 main，未 push
- L2/L3 测试未在对应提交上重跑；L1 本环境 103 条通过
