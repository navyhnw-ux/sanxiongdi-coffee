# COF-AI-V12 实施报告（2026-11-18）

## 声明

- **本地分支**：`cursor/ai-analysis-v12-6c81`
- **HEAD**：见下方 git log；基线 `dbfb768`（ui-v1-phase1 + r8.2）
- **未** git push / PR / 合并 main / 部署 / 线上写入 / 执行任何 migration（含既有 `20261116_r82_*` 与本次 stub）
- 未触碰 tbcoffee / threebroco.com；未读展示密钥
- UI V2.0 Efficiency 任务在独立环境从 `3ba847f` 开工：**本分支未操作对方分支**

## 阶段结果

| 阶段 | 内容 | 提交 |
|---|---|---|
| 0 审计 | `docs/ai-v12-audit-20261118.md` | `34aee8d` |
| 1 资格+快照+证据 | sample-eligibility / analysis-snapshot / evidence-level | `34aee8d` |
| 2 事件/门禁 | candidateStrength、TP≠Yellow 测、经验晋升、用量护栏 | `bbce11b` |
| 3–4 集成 | suggestion-service 正式同伴过滤、explain API、建议 UI 提示 | `a6eceb8` |

## 验证

- 全量 tests：**183 passed**
- lint / typecheck / build：通过
- 迁移静态：仓库 `supabase/migrations` 未新增可执行文件；设计 stub 在 `docs/ai-v12-analysis-snapshots.migration.stub.sql`（**未执行**）

## 行为要点

1. 正式历史排除 demo / 未完成；按实体去重；证据等级规则写入（`isProbability: false`）
2. 算法事件不再使用 `confidence` 字段名；TP 候选 ≠ Yellow
3. AI 解释：白名单 DTO、禁焙参/注入/模型 confidence；未配置 → `AI_UNCONFIGURED`；自主研究默认关；无日预算不可无限外呼
4. 经验晋升须人工；禁止自动改执行参数

## 限制 / 未完（待用户或线上授权）

- 实况 LLM 外呼与费用单价：环境占位 `AI_CALL_NOT_ENABLED_IN_ENV` / 预算 env
- 云端 RLS/Storage 真机、同炉重导显式 entity 列：依赖后续 schema 授权
- 多对照实验 UI 与混杂因素完整建模：domain 门禁已有，产品 UI 未扩
- 袋标 OCR 仍保留 OCR 读数 `confidence`（非分析证据等级）

## 未来与 UI 分支合并可能冲突文件

- `src/components/suggestion/suggestion-report.tsx`
- `src/app/production/suggestions/page.tsx`
- （若对方也改）`src/services/suggestion-service.ts`、`src/domain/suggestion.ts`

## 产物

- 源码 bundle：见 `/opt/cursor/artifacts/…bundle`
- 截图：建议引擎 1440/390
- 本报告与审计文档在 `docs/`
