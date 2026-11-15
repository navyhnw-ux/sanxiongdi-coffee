# Sprint 4 交付说明

## 「1 Issue」徽章

完整报错（控制台）：Recharts `LineChart` 在 SSR 与客户端水合时生成的 `clipPath` / 网格坐标不一致，触发 React hydration mismatch，Next Dev Tools 显示红色「N 1 Issue」。

1. **应用问题（已修）：** Hydration mismatch。  
   - 处理：`CurveChart` 用 `useSyncExternalStore` 仅客户端渲染 SVG；图例在 SVG 外；窄屏边距与底栏 `padding` / `scroll-padding` / `safe-area` 保留。  
   - 验证：`pageerror` 为空，Issue 计数清零。
2. **开发态占位（已关）：** 水合修完后徽章曾变为 `data-error="false"`，但左下角 N 图标仍挡住「工作台」。  
   - 处理：`next.config.ts` 设 `devIndicators: false`；`HideNextDevBadge` 在开发态 POST `/__nextjs_devtools_config` 写入 `disableDevIndicator: true`。仅影响开发预览，非业务逻辑。  
   - 另保留 `allowedDevOrigins: ["127.0.0.1","localhost"]`，避免经 127.0.0.1 拉 `_next` 被拦。

## Sprint 4 范围（已实现）

- 杯测模板 + 版本（演示模板明确标注）
- 杯测会话：草稿评分 → 提交；缺陷标签仅观察
- 质量状态联动：须 `confirmInventoryQualityChange` 才改写 `roasted_lots.quality_status`
- 批次比较（2–6 批）
- 受控实验：单主变量校验 + 结果记录
- 持久化：SQLite + `supabase/migrations/20261115_sprint4_cupping.sql`（无伪造密钥）

未做：Sprint 5+（配方/包装/订单/建议引擎）。

## 测试与质量门禁

- `npm test`：**56** passed（15 files）
- `npm run lint` / `typecheck` / `build`：通过

## 截图

- `/opt/cursor/artifacts/sprint4-*.png`（曲线移动端无红徽章、底栏「工作台」可见；杯测/实验相关页）

## 待确认

- 工作室真实杯测评分模板与步进
- 质量状态流转是否需更严（如隔离后禁止直接放行）
- 实验与杯测会话的强绑定策略
