# AI 能力边界与接入约定（草案）

三兄弟烘焙台账以**库存守恒、可复现曲线、可追溯建议**为主。AI 只做辅助录入与解释，**不得**自动改库存、自动下发机台参数。

## 1. 拍照识别（入库 / 袋标）

| 问题 | 结论 |
|------|------|
| 要不要 AI？ | **要**（视觉 OCR / 版面理解），纯规则难覆盖各国袋标 |
| 本轮做不做？ | **先预留接口，不接死供应商**；手工录入仍是主路径 |
| 落点 | 「生豆入库」批次旁：拍照 → 回填供应商批次号 / 产地 / 水分等可编辑草稿 |

建议契约（服务端 Route Handler）：

```ts
// POST /api/ai/label-ocr  （未实现；仅约定）
// body: multipart image
// → { ok, value: { supplierLotCode?, originCountry?, region?, processMethod?, moisturePercent?, confidence, rawText } }
```

前端只接受「草稿回填」，用户确认后才提交入库幂等键。

## 2. 建议引擎

现状：`suggestion-rules-v1-experimental` **确定性规则**（同机历史、样本门槛、L0–L3），已禁止自动写生产参数。

| 能力 | 是否需要 LLM |
|------|----------------|
| 同机检索 / 样本门禁 / 可比性 | **否**（继续规则引擎） |
| 实验设计骨架（改一个主变量） | **否**（规则即可） |
| 自然语言解读报告、对照杯测叙述 | **可选** LLM，叠在规则结果之上 |

**不要**用 LLM 替换规则引擎做「该怎么焙」的硬结论；可加一层：

```ts
// POST /api/ai/explain-suggestion  （未实现）
// body: { suggestionReportId }
// → { ok, value: { narrativeZh, caveats[] } }  // 仅解释，不新增可执行参数
```

## 3. 接「我们的」还是预留？

推荐：**预留统一适配层，默认接你们已有的模型网关**（若已有 OpenAI 兼容 / Cursor / 自建），本地无密钥时返回明确「未配置 AI」而不假装识别成功。

```ts
// src/services/ai/provider.ts  （规划）
export type AiProvider = {
  ocrBagLabel(image: Blob): Promise<Result<LabelOcrDraft>>;
  explainSuggestion(report: SuggestionReport): Promise<Result<string>>;
};
```

环境变量（勿入库密钥）：`AI_BASE_URL`、`AI_API_KEY`（或工作室级密钥表）。云端 migration 仅在真正落库时再加。

## 4. 优先级

1. 表单对齐与主路径可用性（本轮）
2. OCR 适配器 + 入库草稿回填（下一轮可切片）
3. 建议引擎解释层（规则稳定后再加）
