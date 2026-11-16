# UI V1.0 第三阶段 · 生豆库存列表诊断

| # | 差异 | 现状 | 目标 |
|---|------|------|------|
| 1 | 宽度/边距 | `max-w-5xl` + 组件内 `px-4` 与 AppShell 叠套 | `max-w-[1240px]`，去掉重复 padding |
| 2 | 断点 | 表 `md:`，与壳层 `lg` 不一致 | 表 `lg:`；手机列表 `min-h-14` |
| 3 | 状态 | StatusBadge 可保留 | 继续 StatusChip 语义，文案不只靠色 |
| 4 | 加载/失败 | 无 loading/error | 补齐 |
| 5 | 数字 | MetricValue/tabular 部分有 | 重量列统一 right + tabular-nums |
| 6 | 空态 | 可用 | 保持用户口吻，无开发者旁白 |
