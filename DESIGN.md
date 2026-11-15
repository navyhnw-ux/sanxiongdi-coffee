# 三兄弟咖啡 · Design system (r3 → r4)

Operate-mode studio ledger. Cropster-inspired **structure** (multi-level nav, dense tables, chart workspace) with an original palette — never mint green, Cropster logo, or their curve colors.

## Tokens (CSS variables in `src/app/globals.css`)

| Role | Token | Value |
|------|--------|--------|
| Background | `--background` | `#FAF8F0` |
| Primary / sidebar | `--primary` / `--sidebar` | `#314235` |
| Text | `--foreground` | `#241E19` |
| Border | `--border` | `#D4D0C6` |
| Hold | `--status-hold` | `#B42318` |
| Warn | `--status-warn` | `#8A5A00` |
| Pass | `--status-pass` | `#1F6B3A` |
| Curve BT | `--curve-bt` | `#1F4E40` |
| Curve ET | `--curve-et` | `#9A4E24` |
| Curve RoR | `--curve-ror` | `#2F5F7A` |

Components must use Tailwind theme classes (`bg-background`, `text-primary`, `border-border`, `text-status-hold`, `stroke-curve-bt`, …). No raw hex in TSX.

## Layout

- Desktop: sticky sidebar + top bar (date · studio · 离线预览 / 离线 · search)
- Mobile: bottom tabs + true reflow (not scaled desktop)
- Page chrome: `Toolbar` title + one short description + action group
- Lists: hairline dividers; avoid card stacks unless the card is the interaction surface
- Numbers: `tabular-nums` / `font-num`
- Touch: primary controls `min-h-11` (≥44px); floor-mode event buttons ≥44px

## Feedback

- Loading: skeleton or button busy label（处理中…）
- Errors: reason text via `FormAlert` / status hold surface
- Demo rows: `DemoBadge` → 「演示数据」
- Offline: plain Chinese（离线 / 离线预览 / 未连接云端）

## Icons & charts

- Lucide icons in nav
- Recharts for BT/ET/RoR; series colors from curve tokens
