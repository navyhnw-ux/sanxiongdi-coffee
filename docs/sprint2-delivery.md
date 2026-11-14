# Sprint 2 交付说明

## 范围完成情况

| 项 | 状态 |
| --- | --- |
| 新建烘焙（分步） | 完成 |
| 领料 / 退料（库存流水） | 完成（`roast_issue` / `roast_return`） |
| 烘焙批次状态机 | 完成 |
| 事件记录 + 实际投入/产出 | 完成 |
| 熟豆批次生成 | 完成（完成时 `pending`） |
| 曲线引擎 / Artisan | **未做**（Sprint 3） |

## 变更要点

- 领域：`src/domain/roast-batch.ts`（状态转移、净领料、完整度）
- 库存过账扩展：`issue_out` / `return_in`；重建余额含领退料
- 服务：`src/services/roast-service.ts`
- 迁移：`supabase/migrations/20261115_sprint2_roast.sql` + `sqlite-schema.sql`
- UI：`/production/roasts`、`/new`、`/[id]`（现场事件骨架，无曲线）

## 守恒口径（保留 Sprint 1）

- 前端不直接改余额；确认领料才过账扣减可用已放行
- 草稿计划量不影响库存
- 实际投豆 ≤ 净领料（已领 − 已退）；不可用领料量替代实际投豆
- 退料必须关联原领料单据；幂等键防重复

## 测试命令与结果

```text
npm run test
# Test Files  8 passed (8) | Tests  43 passed (43)

npm run lint        # 0 errors
npm run typecheck   # exit 0
npm run build       # Next.js 16.4.6 通过
```

单元约 +10（roast-batch、inventory-posting 领退料）；集成 +5（roast-service）。

## 待确认项

1. 取消批次：当前要求净领料为 0（须先退尽）；是否允许「记录实际消耗后取消」待产品确认。
2. 多 Lot 拼配 UI：服务已支持多行；新建向导本轮仅单 Lot。
3. 熟豆批次尚无独立质量放行/销售库存账（Sprint 4/5）。
4. 接真实 Supabase 仍缺密钥；勿编造。

## 演示数据

工作台等处仍带「演示数据」Badge 的 Sprint 0 摘要；烘焙列表/详情为真实 SQLite 记录，非演示冒充。

## 截图

| 截图 | 说明 |
| --- | --- |
| `/opt/cursor/artifacts/sprint2-roasts-desktop.png` | 批次列表桌面 |
| `/opt/cursor/artifacts/sprint2-roasts-mobile.png` | 批次列表移动 |
| `/opt/cursor/artifacts/sprint2-roast-new-desktop.png` | 新建分步桌面 |
| `/opt/cursor/artifacts/sprint2-roast-new-mobile.png` | 新建分步移动 |
| `/opt/cursor/artifacts/sprint2-roast-detail-desktop.png` | 烘焙中详情桌面 |
| `/opt/cursor/artifacts/sprint2-roast-detail-mobile.png` | 烘焙中详情移动 |
