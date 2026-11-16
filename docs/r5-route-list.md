# r5 全站统一 · 路由清单

目标：全部页面对齐 r3/r4 Operate 设计语言（AppShell / Toolbar / 分割线列表 / StatusChip / DemoBadge / 表单控件 / 加载与错误态 / 移动端真适配）。

## 一级导航页（须 1440 + 390 截图）

| 路由 | 名称 | r4 状态 | r5 计划 |
|------|------|---------|---------|
| `/` | 工作台 | 已对齐 | 校对 DemoBadge |
| `/production/roasts` | 烘焙批次 / 曲线库 | 已对齐 | 校对 |
| `/production/live` | 现场模式 | 已对齐 | +开始烘焙 |
| `/production/roasts/new` | 新建烘焙 | 待统一 | 统一 |
| `/production/compare` | 曲线对比 | 已对齐 | +ET/RoR 开关 |
| `/production/cupping` | 杯测 | 已对齐 | 链接改指标比较 |
| `/production/cupping/compare` | 杯测指标比较 | 新增 | 质量导航下 |
| `/production/experiments` | 实验 | 待统一 | 统一 |
| `/inventory` | 生豆 | 已对齐 | 校对 |
| `/commerce/trace` | 熟豆 | 待统一 | 统一 |
| `/commerce/stocktakes` | 盘点 | 待统一 | 统一 |
| `/inventory/movements` | 单据 | 待统一 | 统一 |
| `/commerce/orders` | 订单 | 待统一 | 统一 |
| `/commerce/shipments` | 发货 | 待统一 | 统一 |
| `/production/recipes` | 配方 | 待统一 | 统一 |
| `/production/blends` | 拼配 | 待统一 | 统一 |
| `/production/packaging` | 包装 | 待统一 | 统一 |
| `/production/suggestions` | 建议引擎 | 待统一 | 统一 |
| `/settings/studio` | 工作室 | 已对齐 | 校对 |
| `/settings/studio/members` | 成员 | 已对齐 | 校对 |
| `/settings/sync` | 数据同步 | 已对齐 | 校对 |
| `/production/machines` | 机器 | 待统一 | 统一 |
| `/login` | 账号 | 已对齐 | 校对 |

## 二级 / 详情 / 表单

| 路由 | 名称 |
|------|------|
| `/production/roasts/[id]` | 烘焙详情 |
| `/production/roasts/[id]/curve` | 单批曲线 |
| `/production/cupping/new` | 新建杯测 |
| `/production/cupping/[id]` | 杯测详情 |
| `/production/experiments/new` | 新建实验 |
| `/production/experiments/[id]` | 实验详情 |
| `/production/recipes/new` | 新建配方 |
| `/production/recipes/[id]` | 配方详情 |
| `/production/suggestions/[batchId]` | 建议报告 |
| `/inventory/green-lots/[id]` | 生豆 Lot 详情 |
| `/inventory/receipts/new` | 新建入库 |
| `/commerce/orders/new` | 新建订单 |
| `/commerce/orders/[id]` | 订单详情 |
| `/commerce/returns` | 退货 |
| `/commerce/page` | 经营入口 |
| `/production/page` | 生产入口 |
| `/welcome` | 欢迎 / 引导 |
| `/invite/accept` | 接受邀请 |

## 规范摘要

- 令牌：`background` / `primary` / `foreground` / `border` / `curve-bt|et|ror` / status-*
- 禁止 Cropster 品牌色与 logo；禁止内联未定义色
- 数字 `tabular-nums`；现场按钮 ≥44px
- 角色称「老板」；viewer 看不到配方组
- 演示数据：自然中文名 + `DemoBadge`
- 不复制 Artisan GPL 代码；不下发烘豆机控制指令
