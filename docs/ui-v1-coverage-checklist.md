# UI V1.0 核心页面覆盖清单（收尾停止条件）

分支 `cursor/ui-v1-phase1-6c81` · 本地 HEAD 见最新 commit。

图例：**已修** = 本轮有外观改动；**已核验** = 符合规范仅确认；**未深改** = 明确排除深改。

| 页面 | 路径 | 状态 | 备注 |
|------|------|------|------|
| 工作台 | `/` | 已核验 | P1 |
| 烘焙批次列表 | `/production/roasts` | 已核验 | P2 |
| 生豆库存列表 | `/inventory` | 已核验 | P3 |
| 库存流水 | `/inventory/movements` | 已核验 | P5 |
| 订单列表 | `/commerce/orders` | 已核验 | P4 |
| 发货列表 | `/commerce/shipments` | 已核验 | P5 |
| 杯测列表 | `/production/cupping` | 已核验 | P5 |
| 配方列表 | `/production/recipes` | **已修** | P6 表+手机列表 |
| 实验列表 | `/production/experiments` | **已修** | P6 |
| 退货 | `/commerce/returns` | **已修** | 壳层+触控行 |
| 盘点 | `/commerce/stocktakes` | **已修** | 壳层 |
| 拼配/包装/建议/机器 | `/production/blends` 等 | **已修** | 壳层 |
| 成品对账 | `/inventory/reconciliation` | **已修** | 壳层 |
| 新建烘焙向导 | `/production/roasts/new` | **已修** | 去叠套 padding |
| 生豆入库表单 | `/inventory/receipts/new` | **已修** | 壳层 |
| 新建订单/杯测/实验/配方 | 对应 `/new` | **已修** | 壳层；表单控件已核验 min-h-11 |
| 烘焙详情 | `/production/roasts/[id]` | **已修** | 壳层；Toolbar break-words |
| 生豆详情 | `/inventory/green-lots/[id]` | **已修** | 壳层+返回 |
| 订单详情 | `/commerce/orders/[id]` | **已修** | 壳层+返回 |
| 配方/实验/杯测详情 | 对应 `[id]` | **已修** | 壳层 |
| 设置成员/同步/工作室 | `/settings/*` | **已修** | 去叠套 padding |
| UI 夹具 | `/ui-preview/lists` | 已核验 | 有数据表/列表 |
| 曲线工作区/对比 | `/production/roasts/[id]/curve` 等 | **未深改** | 待确认；不改算法 |
| 生产流程图 | `/production/flow` | **未深改** | 待确认 |
| 机台控制台 | machines/HB | **未深改** | 不下发控制 |
| 登录/欢迎/邀请 | bare shell | **已核验** | 壳层例外 |

剩余业务决策（仅记录，不擅自改）：曲线页视觉规范是否纳入下一迭代；流程图/机台控制台是否做 Operate 密度重排。
