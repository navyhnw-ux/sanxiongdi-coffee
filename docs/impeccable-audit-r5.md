# Impeccable · r5

> **archived** — 历史审计，非正式现行规格。现行版本：产品 V2.2 / UI V1.0 / 代码 R8.2。权威 UI 见 `docs/design-system.md`。

## Detect

- 源码扫描：无新增阻断项。
- 对运行中页面（工作台 / 曲线对比 / 现场 / 订单）：仅报 `cream-palette`（`--background #FAF8F0`）。此为 r3 起既定工作室台账令牌，**接受保留**，不改色板。

## 本轮已对齐

- 一级列表页：Toolbar + 分割线列表 + DemoBadge
- 曲线对比：BT 默认；ET / RoR 开关；`--curve-*` 令牌；多批次线型/透明度
- 现场：开始烘焙（issue→start，仅平台状态）
- 杯测指标比较：`/production/cupping/compare` 挂在「质量」
- 演示名：自然中文；`isDemo` + DemoBadge

## 仍可后续拍板

1. 建议引擎是否进移动端主 Tab（现仅桌面导航 / 更多）
2. 经营入口 `/commerce` 是否保留独立枢纽页
3. 配方详情对 viewer 的服务端硬拦截（现仅导航隐藏）
4. Vercel 无持久磁盘时的 SQLite 回退策略（建议强制云端）
