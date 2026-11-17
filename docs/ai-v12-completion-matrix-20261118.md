# COF-AI-V12 完成 / 保守禁用 / 未完成矩阵

更新：定点验收收尾（经验证据门禁 / LLM 断言 / 快照失效面）。无 push / PR / 部署 / 线上 migration。

| 项 | 状态 | 测试/证据 |
|---|---|---|
| 用途资格 + 排除 demo/未完成 | **完成** | sample-eligibility + suggestion integration |
| 实体去重（analysis_entity_key / file sha） | **完成** | ai-v12-behavior.integration |
| 快照持久化 `analysis_input_snapshots` | **完成** | persist on suggestion run |
| 事件修订 → stale | **完成** | recordRoastEvent → `events_revised` |
| 杯测修订/提交 → stale | **完成** | saveCuppingDraft / submitCupping → `cupping_changed` |
| 曲线导入/替换 → stale | **完成** | importCurveFile → `curve_changed`/`parse_changed` |
| 失效后重算：新快照写入、旧快照不覆盖 | **完成** | behavior：recalc 后旧 id 仍 stale，新 id fresh |
| 证据等级非概率 | **完成** | evidence-level tests |
| 事件 candidateStrength，TP≠Yellow | **完成** | event-detection / roast-metrics |
| AI 未配置 → AI_UNCONFIGURED | **完成** | analysis-explain.test |
| 网关 mock 成功路径显式断言 status=ok + 白名单/证据绑定 | **完成** | analysis-explain.test（非 `if(ok)` 假绿） |
| 网关失败 / needs_review 可靠断言 | **完成** | 焙参拒绝、空响应、HTTP 503 |
| 自主研究问题默认关 | **完成** | RESEARCH_QUESTIONS_DISABLED |
| 外发白名单 / 禁配方焙参 | **完成** | toOutboundExplainDto + validate |
| 日预算未配置禁无限调用 | **完成** | ai-usage-guard |
| 多批次实验 + 混杂 + 反例 | **完成** | experiment-service + UI + behavior test |
| 经验归档 = 观察归档（`observational_archive`） | **完成** | archive 默认 knowledge_kind；可保存、不改执行规则 |
| `approved_knowledge` = 已验证知识（须有效杯测+曲线+人工审核） | **完成** | 拒绝缺证据；正例夹具写 evidence_snapshot + rule version |
| 关联杯测：非 demo / scored\|submitted / 批次匹配（非仅 ID 存在） | **完成** | experience-evidence + collectExperimentVerificationEvidence |
| 晋升不得改执行参数 | **完成** | experience-promotion |
| 快照「全触发面」百科全书式枚举 | **收窄** | 已覆盖事件/杯测/曲线/重算不覆盖；未单测 `batch_status_changed` / `demo_flag_changed` / `quality_algorithm_upgraded` 全组合 |
| 实况付费 LLM / 线上密钥 | **保守禁用** | 测试仅 mock；不改线上配置 |
| 云端 RLS/Storage 真机 | **未完成** | 待授权核验 |
| 显式 Postgres migration apply | **未执行** | stub 在 docs；r82_* 仍待确认 |
| 完整统计试验平台 | **未完成** | 不在本轮范围 |

语义澄清：

- `archived` / `pending_review` + `knowledge_kind=observational_archive`：**未经验证观察归档**，不是「已验证经验」。
- `approved_knowledge` + `verified_knowledge`：仅当对照+实验均有非 demo 有效杯测与非 demo 可追溯曲线，且 owner/manager 人工审核通过；写入 `evidence_snapshot_json` 与 `promotion_rule_version`；**不**自动改执行规则。

声明：无 push / PR / 部署 / 线上 migration 执行。截图若附带，为页面生成预览，非全流程实操录像。
