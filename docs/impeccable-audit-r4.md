# Impeccable audit / critique · r4 baseline (pre-polish)

> **archived** — 历史审计，非正式现行规格。现行版本：产品 V2.2 / UI V1.0 / 代码 R8.2。

**Date:** 2026-11-15 (Asia/Shanghai)  
**Branch base:** GitHub `main` @ `574dea9` / local cropster tip `3fa10a4`  
**Targets:** `/inventory`, `/production/roasts`, `/production/compare`, `/production/cupping`, `/production/roasts/new`（现场入口）  
**Tools:** `impeccable context`, `impeccable detect` (URL viewport 1440×900), source review against DESIGN.md / r3 chrome.

> Note: `cream-palette` detector warnings fire on `--background: #FAF8F0`. This is an **accepted brand token** pinned in DESIGN.md (not AI-default drift). Tracked below as intentional, not a defect.

## Audit health (0–4)

| # | Dimension | Score | Key finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 2 | Cupping demo/outline badge: low contrast ~1.0:1 (`#f3e4c0` on `#e9e0cc`). Touch targets mostly `min-h-11`, but floor entry is a multi-step wizard without ≥44px event strip. |
| 2 | Performance | 3 | Server-rendered lists; compare is client fetch. No major thrash found. Chart pages not in this five-page set. |
| 3 | Theming | 3 | Tokens exist in `globals.css`. Some pages still use `font-display`/`text-brand-ink` inconsistently vs r3 `Toolbar` + `text-foreground`. |
| 4 | Responsive | 2 | Lists stack on mobile, but compare selection grid and roast list metrics are desktop-first; no dedicated floor landscape layout. |
| 5 | Implementation integrity | 2 | 「对比」nav still opens **批次指标比较**, not **曲线叠加**. 「现场模式」nav points at **新建烘焙向导**, not a workshop live surface with 入豆/转黄/一爆 shortcuts. |

**Overall:** ~2.4 / 4 — usable Operate surfaces, but IA/label mismatch and uneven r3 chrome adoption.

## Critique (design review)

### Strengths
- Shared shell (sidebar / mobile tabs / 离线预览) already matches r3 language.
- Empty states exist with next-action links.
- Status vocabulary partially centralized (`StatusBadge` / `StatusChip`).

### Priority issues (P0–P1)
1. **P0 · 曲线对比叠加缺失** — `/production/compare` compares cupping/status metrics only; no BT/ET overlay chart.
2. **P0 · 现场模式不是车间台** — `/production/roasts/new` is a draft wizard; operators lack a large-tap event console (入豆 / 转黄 / 一爆 / 出豆) and landscape layout.
3. **P1 · 五页视觉不齐** — inventory / roasts / cupping still use older header styles (`font-display text-3xl`) and occasional card/rounded chrome instead of r3 `Toolbar` + hairline lists.
4. **P1 · 加载 / 错误态不全** — cupping list is SSR with no skeleton; compare has busy spinner but inventory/roasts lack explicit loading skeletons on client transitions.
5. **P1 · 徽章对比度** — demo/outline badge fail WCAG AA on cream surfaces.
6. **P2 · 移动端** — roast list end-metrics and compare multi-select need true reflow (full-width rows, sticky action bar) rather than compressed desktop columns.

### Heuristic snapshot (Operate)
- Visibility of system status: 3 (offline chip exists; page-level sync less clear)
- Match real world: 2 (nav labels vs actual tools mismatch)
- Consistency: 2 (r3 pages vs these five)
- Error prevention / recovery: 3 (FormAlert on compare/wizard)
- Aesthetic minimalism: 3 (lists ok; avoid new card stacks)

## Detector evidence (URL scan)

| Antipattern | Severity | Notes |
|-------------|----------|--------|
| `cream-palette` | warning (accepted) | Brand `#FAF8F0` on all five URLs |
| `low-contrast` | warning | Cupping badge text on soft fill — fix via StatusChip / DemoBadge tokens |

## r4 fix plan
1. Align five pages to r3 `Toolbar` + hairline lists + DemoBadge + plain offline Chinese.
2. Replace compare body with **curve overlay** (keep optional metrics strip if useful).
3. Add `/production/live` floor mode (large event buttons, ≥44px, landscape 844×390); point nav「现场模式」there; keep wizard as「新建烘焙」.
4. Fix badge contrast; add skeletons / reasonful errors.
5. Re-run polish + detect; capture screenshots under `docs/screenshots/r4/`.

## Post-fix (after r4 implementation)

| Item | Status |
|------|--------|
| Toolbar + hairline lists on inventory / roasts / cupping | Done |
| `/production/compare` → BT curve overlay (2–6 series) | Done |
| `/production/live` floor mode + nav「现场模式」 | Done |
| Cupping DemoBadge contrast (removed broken Badge outline) | Done |
| Viewer hides「配方与产品」nav | Done |
| Loading skeleton + reasonful FormAlert on overlay/live | Done |
| Screenshots `docs/screenshots/r4/*` | Done |
| Re-detect 1440 | Only accepted `cream-palette` remains |

**Checks:** `tsc --noEmit` pass · `npm test` 94/94 · `npm run build` pass · lint 0 errors.
