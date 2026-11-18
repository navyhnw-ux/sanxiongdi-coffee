# 三兄弟咖啡 · Design system

| 维度 | 版本 |
|------|------|
| 产品规格 | **V2.2** |
| UI 规范 | **V1.0**（权威：`docs/design-system.md`） |
| 代码轮次 | **R8.2** |

Operate-mode studio ledger. Cropster-inspired **structure**（多级导航、密表、曲线工作区）配独立色板 — 禁止 mint 绿、Cropster logo 或其曲线配色。

本文件是仓库根摘要；令牌与组件细则以 [`docs/design-system.md`](docs/design-system.md) 为准。历史 r3→r5 审计见 `docs/impeccable-audit-r5.md`（archived）。

## Tokens (CSS variables in `src/app/globals.css`)

| Role | Token | Value |
|------|--------|--------|
| Background | `--background` | `#F8F7F1`（暖米白；以 globals 为准） |
| Primary / sidebar | `--primary` / `--sidebar` | `#314235` |
| Text | `--foreground` | 深色正文 |
| Border | `--border` | `#E7E3D9` |
| Hold | `--status-hold` | 隔离红 |
| Warn | `--status-warn` | 待复测 / 预警 |
| Pass | `--status-pass` | 合格 / 放行 |
| Curve BT / ET / RoR | `--curve-*` | 见 globals |

Components must use Tailwind theme classes（`bg-background`、`text-primary`、`border-border`、…）。No raw hex in TSX.

## Layout

- Desktop: sticky sidebar + top bar（日期 · 工作室 · 离线预览 / 离线 · 搜索）
- Mobile: bottom tabs + true reflow
- Page chrome: `Toolbar` 标题 + 一句说明 + 操作组
- Lists: hairline dividers；避免 card stacks（除非卡片本身是交互面）
- Numbers: `tabular-nums` / `font-num`
- Touch: primary controls `min-h-11`（≥44px）

## Feedback

- Loading: skeleton 或按钮 busy（处理中…）
- Errors: 业务可读原因（`FormAlert` / status hold）
- Demo rows: `DemoBadge` → 「演示数据」
- Offline: 朴素中文（离线 / 离线预览 / 未连接云端）

## Icons & charts

- Lucide icons in nav
- Recharts for BT/ET/RoR；系列色来自 curve tokens
