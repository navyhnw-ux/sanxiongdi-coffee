# Sprint 3 交付说明

## 范围完成情况

| 项 | 状态 |
| --- | --- |
| Artisan / CSV Parser | 完成（Artisan TSV/CSV；通用 CSV 列映射骨架） |
| 原始文件存储 | 完成（`roast_files.raw_text` 原样保存 + sha256） |
| 数据质量报告 | 完成（缺口/尖峰/重复时间等标记，解析≠质量） |
| BT / ET 曲线 | 完成（Recharts；ET 虚线区分色觉） |
| RoR 局部回归 | 完成（复用 Sprint 0 `calculateRoR`，参数写入分析运行） |
| 事件确认与阶段指标 | 完成（导入事件 + TP 算法候选；`calculatePhaseMetrics`） |
| 真实样本 Fixture | 完成（`fixtures/curves/artisan-ethiopia-sidama-demo.tsv`，标注演示） |
| 建议引擎 / 杯测 | **未做**（Sprint 4+） |

## 变更要点

- 依赖：`recharts@3`
- 迁移：`supabase/migrations/20261115_sprint3_curves.sql` + SQLite schema
- 领域：`artisan-csv-parser`、`generic-csv-parser`、`curve-validation`、`event-detection`
- 服务/API：`curve-service`；`/api/roast-batches/[id]/curve/*`；演示 fixture API
- UI：`/production/roasts/[id]/curve`；批次详情入口「曲线导入与分析」
- 保留 Sprint 2 移动端 `main` 底栏 padding / scroll-padding / safe-area

## 测试

```text
npm run test
# Test Files  12 passed | Tests  48 passed

npm run lint / typecheck / build  # 通过
```

## 截图

| 文件 | 说明 |
| --- | --- |
| `/opt/cursor/artifacts/sprint3-curve-desktop.png` | 曲线分析桌面 |
| `/opt/cursor/artifacts/sprint3-curve-mobile.png` | 曲线分析移动 |
| `/opt/cursor/artifacts/sprint3-curve-mobile-bottom.png` | 移动滚到底（确认无底栏遮挡） |

## 待确认项

1. 通用 CSV 列映射 UI：当前非 Artisan 需映射，界面仅完整支持 Artisan 自动导入。
2. RoR 窗口变更后是否自动重算并落库（现为导入时写入；改窗口需重新导入）。
3. 导入事件是否自动写入 `roast_batch_events`（现保存在分析运行 JSON，不覆盖人工现场事件）。
4. 接真实 Supabase 仍缺密钥；勿编造。
