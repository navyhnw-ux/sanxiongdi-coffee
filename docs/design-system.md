# 全局 UI 设计规范 V1.0

三兄弟咖啡 · 烘焙台账。专业数据管理 + 精品工作室视觉。电脑与手机同等重要。

**禁止**：渐变、玻璃拟态、彩色大卡片、复杂动画；组件内写死十六进制色值；烘焙参数 / 配方配比展示；开发者式文案。

## 1. 颜色令牌

定义于 `src/app/globals.css`（`:root` + `@theme`）。车间现场 `/production/live` 使用 `.floor-dark` 暗色变体。

| 角色 | 令牌 | 值 |
|------|------|-----|
| 页面背景 | `--background` | `#F8F7F1` 暖米白 |
| 主品牌 | `--primary` | `#314235` 森林绿 |
| 辅助 | `--brand-brown` | `#795C46` 咖啡棕 |
| 提醒（进行中 / 待复测 / 待处理） | `--status-warn` / `--accent-orange` | `#C47A3C` 烘焙橙 |
| 异常 / 隔离 | `--status-hold` | `#B7473C` 隔离红（普通待办禁用红） |
| 正常 / 已放行 | `--status-pass` | 深绿 |
| 未开始 | `--status-idle` | 灰 |
| 边框 | `--border` | `#E7E3D9` |
| 正文 | `--foreground` 等 | 深色，目标 WCAG AA |

流程连线：主链 `--edge-main`（深绿细线）、返工 `--edge-return`（橙虚线）、隔离 `--edge-hold`（红粗线）。

## 2. 字体

自托管 OFL 字体，见 `src/fonts/README.md`。不依赖 Google Fonts CDN。

- **Urbanist 细体**：仅页面大标题（`.font-display`）
- **关键数字**：等宽 + `tabular-nums`，字重 ≥500（`.font-num` / `.font-mono-id`）
- **节点名 / 卡片标题**：中等字重，层级高于次要说明
- **中文**：系统栈回退（PingFang SC / Microsoft YaHei）

Viewport **允许双指放大**（不设 `maximumScale: 1`）。

## 3. 组件

### 卡片

- 圆角统一 `rounded-lg`（约 12px），内边距 `p-4` / `p-5`
- 标题置顶；阴影极轻（`shadow-[0_8px_24px_rgb(36_30_25/0.05)]`）
- 避免过度卡片化；批次详情可用「分割线数据行」代替卡片墙

### 表格

突出：**批次号、重量、状态、操作**。数字等宽。

### 按钮 / 标签 / 表单 / 弹窗

- 主按钮：森林绿；可点区域 ≥44px
- 状态标签：橙=提醒，红=仅异常，绿=放行，灰=未开始
- 复杂录入 → 独立表单页；简单确认 → 轻量弹窗

### 空 / 加载 / 错误

- 空状态说明下一步
- 加载用骨架（`.skeleton`）
- 错误写清原因 + 重试入口

### 演示数据

始终带「演示数据」徽标，不得被误认为实库存。

## 4. 布局

| | 桌面 | 手机 |
|--|------|------|
| 导航 | 侧边栏 + 顶部栏 | 底部导航 |
| 内容 | 主内容区 | 单列 |
| 主操作 | 顶栏 / 区块内 | 底部主操作区 |

## 5. 库存与生产交互顺序

一律：

1. 选择对象  
2. 确认  
3. 校验  
4. 提交  
5. 更新库存  
6. 记录操作日志  

**必须防止**：

- 重复扣库存（幂等键、提交中禁用按钮）
- 批次失去关联
- 杯测未完成就放行

本轮若发现代码违反，记入交付报告「现有违规点」，不必全部修完。

## 6. 可复用组件（本仓库）

| 组件 | 路径 |
|------|------|
| `StatusChip` | `src/components/ui/status-chip.tsx` |
| `DemoBadge` | `src/components/ui/demo-badge.tsx` |
| `Toolbar` | `src/components/ui/toolbar.tsx` |
| `EmptyState` / `FormAlert` | `src/components/ui/` |
| `PanelCard` | `src/components/ui/panel-card.tsx` |
| `MetricBlock` | `src/components/ui/metric-block.tsx` |

## 7. 交互顺序：已知违规（本轮仅登记）

以下现有代码与「选择 → 确认 → 校验 → 提交 → 更新库存 → 记日志 / 防重复扣库存」不完全一致，**本轮未全部修复**：

1. **幂等键含 `Date.now()` / `randomUUID()`**：重试会生成新键，无法防重复提交。见 `release-lot-form.tsx`、`roast-batch-detail.tsx`（退料）、`goods-receipt-form.tsx`、`order-actions.tsx`、`return-actions.tsx`、`stocktake-form.tsx`、`blend-run-form.tsx`、`packaging-run-form.tsx`。
2. **质量放行与杯测门禁**：`/api/inventory/release` 与 `ReleaseLotForm` 未强制校验「杯测已完成」；熟豆放行链路同样缺少杯测完成门禁的统一校验。
3. **部分表单提交中态**：多数表单已有 `disabled={saving|busy}`，但并非所有库存变更入口都保证「提交中禁用 + 稳定幂等键」双保险。
