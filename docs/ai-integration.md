# AI 能力边界与接入约定

三兄弟烘焙台账以**库存守恒、可复现曲线、可追溯建议**为主。AI 只做辅助录入与解释，**不得**自动改库存、自动下发机台参数。

## 1. 拍照识别（入库 / 袋标）— 已落地切片

| 问题 | 结论 |
|------|------|
| 要不要 AI？ | **要**（视觉 OCR / 版面理解），纯规则难覆盖各国袋标 |
| 本轮做了什么？ | `POST /api/ai/label-ocr` + 生豆入库「拍照 / 选图识别」回填可编辑草稿 |
| 落点 | 「生豆入库」：拍照 → 回填供应商批次号 / 产地 / 水分等 → **用户核对后**再确认入库 |

```ts
// POST /api/ai/label-ocr
// body: multipart field `image`（JPEG/PNG/WebP/GIF，≤4MB）
// optional: preferDemo=true|false（省略则由服务端 AI_OCR_ALLOW_DEMO / NODE_ENV 决定）
// → { ok, value: LabelOcrDraft, warnings? }
// LabelOcrDraft.source: "configured" | "demo" | "unavailable"
```

前端只接受「草稿回填」，用户确认后才提交入库幂等键。`source=demo` 时 UI 显示演示徽标，禁止当成真实 OCR。

未配置 `AI_BASE_URL` + `AI_API_KEY` 时：开发环境默认返回标明 `demo` 的草稿；生产需显式 `AI_OCR_ALLOW_DEMO=1`，否则返回明确错误。

## 2. 建议引擎（V1.2 已加固）

现状：`suggestion-rules-v1-experimental` **确定性规则**（同机历史、样本门槛、L0–L3），已禁止自动写生产参数。

正式历史同伴：排除 demo / 未完成；实体去重；证据等级由规则写入（非模型 confidence）。分析输入快照写入 `SuggestionReport.analysisSnapshot`。

| 能力 | 是否需要 LLM |
|------|----------------|
| 同机检索 / 样本门禁 / 可比性 | **否**（继续规则引擎） |
| 实验设计骨架（改一个主变量） | **否**（规则即可；参数须人工填写） |
| 自然语言解读报告 | **可选** LLM，叠在规则结果之上 |

**不要**用 LLM 替换规则引擎做「该怎么焙」的硬结论。只读解释层：

```ts
// POST /api/suggestions/[batchId]/explain
// body: { humanQuestion?: string | null }  // 自主研究问题默认关闭
// → Result: unconfigured | disabled | needs_review | ok
// 外发白名单 DTO：不含内部配方/可重建焙参；拒绝模型自报 confidence 与可执行参数文本
```

实现：`src/services/ai/analysis-explain.ts`；用量护栏见 `src/domain/ai-usage-guard.ts`（无日预算禁止无限外呼）。本环境默认不实况外呼 LLM。

## 3. 适配层与密钥

统一入口：

- OCR：`src/services/ai/label-ocr.ts`（OpenAI 兼容视觉网关）
- 建议解释：`src/services/ai/analysis-explain.ts`（只读；未配置明示失败）

环境变量（勿入库密钥，见 `.env.example`）：

- `AI_BASE_URL` — 网关根 URL（如 `https://api.openai.com/v1`）
- `AI_API_KEY` — 密钥
- `AI_VISION_MODEL` — 默认 `gpt-4o-mini`
- `AI_OCR_ALLOW_DEMO` — `1`/`0`；未设时非 production 允许演示草稿
- `AI_MAX_CALLS_PER_DAY` — 解释层日配额；未设则拒绝无限调用

## 4. 优先级

1. ~~表单对齐与主路径可用性~~
2. ~~OCR 适配器 + 入库草稿回填~~
3. ~~建议引擎解释门禁（白名单 / 未配置 / 禁焙参）~~
4. 实况 LLM 外呼与云端 RLS/真机（待用户授权与预算）
