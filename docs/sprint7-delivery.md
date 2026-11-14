# Sprint 7 交付说明

## 范围（已实现）

- 同机历史批次检索（跨机 score=0，禁止数值迁移）
- 数据质量诊断（L0：无曲线 / 探针异常 / 缺口 / 事件待确认）
- 候选假设（L2）与可验证实验设计（L3，达样本门槛且须人工确认）
- 建议结果统一标注「建议 / 试验」；`autoApplyForbidden`；本轮不产出 L4
- 审计表 `suggestion_runs`（可选归档，不写生产参数）

未做：自动下发、自动改生产参数、跨机处方、固定 DTR 目标、Sprint 8+。

## 能力边界

- 规则版本：`suggestion-rules-v1-experimental`
- 样本门槛可配置，未达门槛只显示历史与 L0–L2，不显示模型预测
- 图表仅客户端渲染；图例外置；阶段占比为观察比较

## 布局

保留 `AppShell`：`pt-*` + `pb-[var(--mobile-bottom-nav-clearance)]`。

## 测试与门禁

- `npm test`：**78** passed
- lint / typecheck / build：通过

## 待确认

- 真实工作室的 L3 样本门槛（同机批次数、杯测次数）是否需上调
- FCs「人工确认」是否强制写回 `roast_batch_events.source=manual`
- 建议归档保留策略与是否与杯测会话强绑定评估流程
- 是否在更多真实批次验证后再开放 L4 经验规则
