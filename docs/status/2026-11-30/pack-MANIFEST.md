> 本文件是 2026-11-30 资料包的盘点记录。2026-12-01 事实校准：这批资料已由 PR #6 合入 `staging/saas-m0-h1`（合并提交 `49f915b2`），未进 `main`，未部署。下文若仍写「拟上传」「建议日后」，指的是当时的清单结构；现状以本段和 `DEV-SUMMARY.md` 第 6 节为准。

# 资料包清单（github-docs-pack-20261130）

整理时间：2026-11-30 Asia/Shanghai。  
目标仓库：私有 `navyhnw-ux/sanxiongdi-coffee`。  
**当前事实（2026-12-01 核对）：这批资料已经由 PR #6 合入 `staging/saas-m0-h1`，合并提交 `49f915b2cf1c22d79cc85b88e75680b8d5188ef0`（2026-11-30 11:17 Asia/Shanghai）。未进 `main`，未部署。** 整理当时写过「本包只是准备好的上传稿。尚未 git commit、push、开 PR、合并或部署。未克隆该仓库。」那段话只保留为上传前的历史记载，不再当作现状。

对照过的 GitHub 引用（本次 MCP 只读）：

| 引用 | SHA | 用途 |
|------|-----|------|
| `main` / tag `v0.9.0` / `integration-ui-ai-v1` | `b5e2ad1db8436abaa0eb65be26e764f9a4b953d8` | 正式代码基线 |
| `staging/saas-m0-h1` 当前 HEAD | `49f915b2cf1c22d79cc85b88e75680b8d5188ef0` | PR #6 合并提交（2026-11-30 11:17 Asia/Shanghai）；未进 main |
| V1.2 升级历史提交（不是分支当前 HEAD） | `2292255c2483efd3da807583955d084d85bd04d9` | 2026-11-28 01:11。本包当初从这个 SHA 拉文档分支；不要再把它写成当前 HEAD，或当作新的拉分支起点 |
| PR #5 head `cursor/h1-member-compat-adr007-008-a07e` | `dd533f1b0770d3db0521307fe6019f681afa6b33` | 仍开放、未合并；base 分支仍是 `staging/saas-m0-h1`。先前 head 是 `30b6682e653675d9bfc3d40c187069b179c64b24`。加载、错误、空状态修复在 `dd533f1`，不是 P1-A 完成 |
| PR #4 head `docs/unified-spec-v1` | `fdc02099ff64fc8e7989e8c550efea76f3043baf` | 未合并文档 |
| 补充对照（非「选定必须去重」集，但已用于避免误报缺失） | PR #2 `fb1f771b`；`docs/store-ops-plan-v3` `67611726`；`cursor/m0-debug-record-2026-11-25-9767` `da42a218` | 见各节 |

上传结果（已执行）：PR #6 已把本包合入 `staging/saas-m0-h1`，合并提交 `49f915b2`，未进 `main`，未部署，没有和 PR #5 的代码混在一次合并里。标题里写了「不要合并到 main」。不要覆盖 GitHub 上较新的同名文件这一条仍然有效。原先「日后上传建议（未执行）：从 `staging/saas-m0-h1` 拉新分支，对 `staging/saas-m0-h1` 开 PR」是上传前的写法，步骤已经完成。

`copies/` 目录按「拟写入仓库的路径」摆放。两份新文档在本包的 `docs/status/2026-11-30/`。这些路径已由 PR #6 写入仓库，未进 `main`。

---

## A. 本次新建、建议上传

| 本包路径 | 来源 | 是否已在选定 GitHub 引用上 | 建议仓库路径 | 备注 |
|----------|------|------------------------------|--------------|------|
| `docs/status/2026-11-30/DEV-SUMMARY.md` | 本次新写 | 否 | `docs/status/2026-11-30/DEV-SUMMARY.md` | 这段时间的开发总结 |
| `docs/status/2026-11-30/NEXT-PLAN.md` | 本次新写 | 否 | `docs/status/2026-11-30/NEXT-PLAN.md` | 下一步工作计划 |

根目录 `MANIFEST.md`、`EXCLUDE.md`、`SECRET-SCAN.md` 是资料包说明，建议作为同一 PR 的 `docs/status/2026-11-30/pack-MANIFEST.md` 等一并上传，或仅留在工作区不入库。默认建议：**把三份说明一并放入** `docs/status/2026-11-30/`，便于审查这次补档做了什么。本包未预先复制那三个文件到 `copies/`，上传时从本包根目录拷贝并改名即可。

---

## B. `copies/` 中建议上传的既有文件（不在选定引用上）

本地 SHA 均用 `git hash-object` 计算。上传时不要改内容。

| 本包 copies 路径 | 本地源路径 | 已在哪些 GitHub 引用 | 建议仓库路径 | 备注 |
|------------------|------------|----------------------|--------------|------|
| `docs/audit/ipad-p0-readonly-audit.md` | `/workspace/threebro/audits/ipad-p0-readonly-audit.md` | 否（选定引用及补充对照均无此 blob） | `docs/audit/ipad-p0-readonly-audit.md` | 2026-11-26 只读审计；当时尚无 `/tablet`。结论仍有效作历史对照，但 P1-A 代码已在 PR #5，阅读时不要当成「仓库里还没有 /tablet」 |
| `docs/audit/members-vs-studio-v0.9.0.md` | `/workspace/threebro/audits/members-vs-studio-v0.9.0.md` | 否 | `docs/audit/members-vs-studio-v0.9.0.md` | 含项目 ref 与「r82 迁移于 11-24 执行」记载；密钥扫描未见连接串。该迁移记载未经本次远程复核 |
| `docs/h1/CLOUD-INTEGRATION.md` | `/workspace/threebro/h1/CLOUD-INTEGRATION.md` | 否 | `docs/h1/CLOUD-INTEGRATION.md` | |
| `docs/h1/FILES.md` | `/workspace/threebro/h1/FILES.md` | 否 | `docs/h1/FILES.md` | 可能提到本地路径；已扫描无密钥 |
| `docs/h1/REPORT.md` | `/workspace/threebro/h1/REPORT.md` | 否 | `docs/h1/REPORT.md` | H1 未完整通过，文内 S12 仍阻塞 |
| `docs/h1/security-definer-matrix.md` | `/workspace/threebro/h1/security-definer-matrix.md` | 否 | `docs/h1/security-definer-matrix.md` | 含 Staging 项目 ref（无密钥） |
| `docs/h1/tests-matrix.md` | `/workspace/threebro/h1/tests-matrix.md` | 否 | `docs/h1/tests-matrix.md` | |
| `docs/h1/app-verify/REPORT.md` | `/workspace/threebro/h1/app-verify/REPORT.md` | 否 | `docs/h1/app-verify/REPORT.md` | 与 `docs/h1/REPORT.md` 不是同一文件（应用侧核验） |
| `docs/m0/brief.md` | `/workspace/threebro/m0/brief.md` | 否 | `docs/m0/brief.md` | **不要覆盖** staging 上较新的 `docs/saas/STAGING-EXECUTION-PLAN.md`（V1.2）。本稿是较早的 M0/任务书材料，仅作历史补档 |
| `docs/releases/v0.9.0-RELEASE.md` | `/workspace/threebro/release-v0.9.0/RELEASE.md` | 否 | `docs/releases/v0.9.0-RELEASE.md` | 含未经本次远程复核的 r82 应用记载与 Vercel beta 部署 id，见总结第 7 节 |
| `docs/reviews/ai-v11-review-20261118.md` | `/workspace/threebro/reviews/ai-v11-review-20261118.md` | 否 | `docs/reviews/ai-v11-review-20261118.md` | |
| `docs/reviews/ai-v12-review-20261118.md` | `/workspace/threebro/reviews/ai-v12-review-20261118.md` | 否 | `docs/reviews/ai-v12-review-20261118.md` | 仓库 `docs/ai-v12-*-20261118.md` 已在 main，是另一批交付报告，不是同一文件 |
| `docs/reviews/ai-v11-source.txt` | `/workspace/threebro/reviews/ai-v11-source.txt` | 否 | `docs/reviews/ai-v11-source.txt` | 设计原文，不是「已实现」证明 |
| `docs/reviews/ai-v12-source.txt` | `/workspace/threebro/reviews/ai-v12-source.txt` | 否 | `docs/reviews/ai-v12-source.txt` | 同上 |
| `docs/reviews/store-ops-plan-20261118.md` | `/workspace/threebro/reviews/store-ops-plan-20261118.md` | 否 | `docs/reviews/store-ops-plan-20261118.md` | v1 历史稿。v3–v3.3 已在 PR #4 / `docs/store-ops-plan-v3`，**不要改名覆盖那些文件** |
| `docs/reviews/store-ops-plan-v2-20261118.md` | `/workspace/threebro/reviews/store-ops-plan-v2-20261118.md` | 否 | `docs/reviews/store-ops-plan-v2-20261118.md` | v2 历史稿，同上 |
| `docs/deliveries/ai-v12/acceptance.md` | `/workspace/threebro/deliveries/ai-v12/acceptance.md` | 否 | `docs/deliveries/ai-v12/acceptance.md` | 同目录下已入库的 `docs/ai-v12-*-20261118.md` 不重复拷贝 |
| `docs/deliveries/ai-v12/final-acceptance.md` | `/workspace/threebro/deliveries/ai-v12/final-acceptance.md` | 否 | `docs/deliveries/ai-v12/final-acceptance.md` | |
| `docs/deliveries/ui-v2-p0/acceptance.md` | `/workspace/threebro/deliveries/ui-v2-p0/acceptance.md` | 否 | `docs/deliveries/ui-v2-p0/acceptance.md` | `docs/ui-efficiency-v2-p0.md` 已在 main，不重复 |
| `docs/deliveries/ui-v2-p0/final-acceptance.md` | `/workspace/threebro/deliveries/ui-v2-p0/final-acceptance.md` | 否 | `docs/deliveries/ui-v2-p0/final-acceptance.md` | |
| `docs/deliveries/integration-ui-ai/integration-notes.md` | `/workspace/threebro/deliveries/integration-ui-ai/integration-notes.md` | 否 | `docs/deliveries/integration-ui-ai/integration-notes.md` | |
| `docs/status/2026-11-25/vercel-readonly-check-LIMITATIONS.txt` | `/workspace/threebro/vercel-readonly-check-20261125/LIMITATIONS.txt` | 否 | `docs/status/2026-11-25/vercel-readonly-check-LIMITATIONS.txt` | 只读检查的限制说明 |

`copies/` 合计 22 个文件。加上 2 份新文档（及可选的 3 份包说明）为拟上传集。

---

## C. 已在 GitHub 选定或密切相关引用上、本包不重复拷贝

### C1. 已在 `main`（因而也在 staging，文件 SHA 相同）

典型条目（截图略，完整树已用 `get_git_tree` 拉取，main 非截图文档与本地 `integration/repo/docs` 一致）：`README.md`、`DESIGN.md`、`PRODUCT.md`、`AGENTS.md`、`docs/design-system.md`、`docs/prd-v2.2.md`、`docs/ai-integration.md`、`docs/ai-v12-*-20261118.md`、`docs/ui-efficiency-v2-p0.md`、`docs/r82-inventory-rpc.md`、`docs/r82-migration-align.md`、各 sprint 交付说明、UI 诊断与路线、截图等。

**不上传这些文件的副本。**

### C2. 仅在 `staging/saas-m0-h1`（及 PR #5 头）上、不在 main — 不重复拷贝

`docs/saas/` 下 15 个文件（本次 SHA 与本地 `integration/repo/docs/saas/` 全部 SAME），包括：

- `STAGING-EXECUTION-PLAN.md`（V1.2，44283 字节，`fbb312df`）
- `ARCHITECTURE-DECISIONS.md`（30505，`b22bc9a9`）
- `PENDING-DECISIONS.md`（6246，`6d3ade7c`）
- `STAGING-BASELINE-REPORT.md`、`STAGING-MIGRATION-HISTORY-MAP.md` 及其他 SaaS 设计文档

另有 `evidence/staging/`（基线、策略快照、函数授权、回滚演练记录等）已在 staging。本包不把这些证据再拷一份，也不新增库转储。

### C3. 已在 PR #4 / `docs/store-ops-plan-v3`，不在 main/staging — 不重复拷贝，但清单中标明位置

- `docs/product/three-brothers-coffee-os-unified-development-spec-v1.0.md`
- `docs/product/three-brothers-coffee-os-product-plan-v1.0.md`
- `docs/architecture/three-brothers-coffee-integrated-architecture-v0.2.md`
- `docs/audit/PROJECT-AUDIT.md`、`DOC-CONFLICTS.md`、`OPEN-QUESTIONS.md`、`PHASE-TASKS.md`、`RISK-REGISTER.md`、`ROADMAP-P0-P4.md`、`CHANGE-SUMMARY.md`、`feature-status-matrix.md/.csv`
- `docs/store-ops-plan-v3.md`、`v3.1`、`v3.2`、`v3.3.md`（本地 `reviews/store-ops-plan-v3*-20261118.md` 与这些 blob SHA 一致）

本地 `deliveries/unified-spec-v1/CHANGE-SUMMARY.md` SHA 与 PR #4 相同。同目录的 `.bundle` / `.patch` 不上传。

### C4. 已在 PR #2，不在 main/staging

- `docs/r8.2-inventory-production-audit.md`（`fdfd30e1`）

### C5. 已在 `cursor/m0-debug-record-2026-11-25-9767`，不在选定引用 — 不拷入本包 copies

路径前缀：`docs/debug-records/2026-11-25-m0/`。

与本地 SHA **一致**（不重复拷贝，上传 staging 时如需可见，更宜从该分支挑选，而不是再传一份）：`ENVIRONMENT.md`（`f9e8b6a0`）、`MIGRATIONS.md`（`81687484`）、`READ-ONLY-CALLS.md`（`c112992f`）、`SCREENSHOTS-STATUS.md`（`cfb1aa24`）。

与本地 **不一致**（禁止用本机副本覆盖该分支）：

| 文件 | 本地 | 该分支 |
|------|------|--------|
| `M0-COMPLETION-REPORT.md` | 13209 字节，`4080c9f8` | 16440 字节，`e09d594f` |
| `README.md` | 1069，`5c9984f2` | 1682，`60f96fc7` |
| `RESTORE-REVIEW.md` | 7131，`176a833e` | 8740，`27d91ca9` |

该分支上还有本包本地清单未逐一哈希的 `ARCHIVE-NOTE.md`、`MIGRATION-REMEDIATION-PLAN.md`、`STAGING-CREATED-AT-REVIEW.md` 等。结论仍以「M0 = BLOCKED」为准（本地与该主题一致），但合并文档时以 GitHub 分支上的完整包优先。

---

## D. 重复与较旧副本（不要覆盖较新 GitHub 版本）

| 本地路径 | 问题 | 处理 |
|----------|------|------|
| `/workspace/threebro/saas-architecture/docs/saas/*` | 与 staging `docs/saas/` 多数 SHA 相同；其中 `ARCHITECTURE-DECISIONS.md` 本地 18987 字节，staging 为 30505 / `b22bc9a9`，本地较旧 | 不上传本地稿 |
| `/workspace/threebro/integration/repo/docs/saas/*` | 与 staging SHA 全部相同 | 不重复拷贝 |
| 本地 store-ops v3–v3.3 | 已在 PR #4 | 不重复拷贝 |
| V1.2 附件（agent attachments 下与 `STAGING-EXECUTION-PLAN.md` 同为 44283 字节） | 即 staging 任务书 | 不另传 |

---

## E. 当时建议的 PR 文件清单

下列清单是当时建议新增的文件。PR #6 实际合入的是含 3 份说明在内的 27 个文件，合并提交 `49f915b2`，未进 `main`，未部署。

1. `docs/status/2026-11-30/DEV-SUMMARY.md`
2. `docs/status/2026-11-30/NEXT-PLAN.md`
3. （可选）`docs/status/2026-11-30/pack-MANIFEST.md`、`pack-EXCLUDE.md`、`pack-SECRET-SCAN.md`
4. `copies/` 下全部 22 个文件，按上表路径写入仓库

合计建议新增：**24 个文件**（不含 3 份可选说明），或 **27 个文件**（含说明改名入库）。
