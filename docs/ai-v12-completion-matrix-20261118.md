# COF-AI-V12 完成 / 保守禁用 / 未完成矩阵

| 项 | 状态 | 测试/证据 |
|---|---|---|
| 用途资格 + 排除 demo/未完成 | **完成** | sample-eligibility + suggestion integration |
| 实体去重（analysis_entity_key / file sha） | **完成** | ai-v12-behavior.integration |
| 快照持久化 `analysis_input_snapshots` | **完成** | persist on suggestion run |
| 事件/杯测/曲线修订 → stale | **完成** | recordRoastEvent / submitCupping / importCurve |
| 证据等级非概率 | **完成** | evidence-level tests |
| 事件 candidateStrength，TP≠Yellow | **完成** | event-detection / roast-metrics |
| AI 未配置 → AI_UNCONFIGURED | **完成** | analysis-explain.test |
| 已配置网关真实调用路径（mock） | **完成** | fetchImpl mock；非法响应 needs_review |
| 自主研究问题默认关 | **完成** | RESEARCH_QUESTIONS_DISABLED |
| 外发白名单 / 禁配方焙参 | **完成** | toOutboundExplainDto + validate |
| 日预算未配置禁无限调用 | **完成** | ai-usage-guard |
| 多批次实验 + 混杂 + 反例 | **完成** | experiment-service + UI + behavior test |
| 经验归档 + 人工审核晋升 | **完成** | experience-service + API |
| 晋升不得改执行参数 | **完成** | experience-promotion |
| 实况付费 LLM / 线上密钥 | **保守禁用** | 测试仅 mock；不改线上配置 |
| 云端 RLS/Storage 真机 | **未完成** | 待授权核验 |
| 显式 Postgres migration apply | **未执行** | stub 在 docs；r82_* 仍待确认 |
| 完整统计试验平台 | **未完成** | 不在本轮范围 |

声明：无 push / PR / 部署 / 线上 migration 执行。
