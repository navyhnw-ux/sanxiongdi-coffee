# Sprint 1 交付说明

## 范围完成情况

| 项 | 状态 |
| --- | --- |
| 供应商 / 生豆档案 / Lot | 完成（服务 + API + 入库表单内创建） |
| 入库单与库存流水 | 完成（草稿 → 过账、冲销、只追加流水） |
| 仓位 / 质量状态 / 余额投影 | 完成（主仓种子；实物 / 质量层 / 预留三维） |
| 并发与幂等测试 | 完成（集成测试） |
| Supabase | 未接入真实项目；提供 Postgres 迁移 + SQLite 可替换层 |

## 变更要点

- 规则：`.cursorrules`、`.cursor/rules/ui-ux-engineering.mdc`
- 迁移：`supabase/migrations/20261114_sprint1_inventory.sql`
- 持久化：`src/db/*`（SQLite / `node:sqlite`），数据目录 `.data/`
- 事务服务：`src/services/inventory-service.ts`、`catalog-service.ts`
- UI：库存列表/详情、入库表单、流水、质量放行；数字用 `MetricValue` + `tabular-nums`
- 工作台「今日概览」：`text-brand-primary` + `font-bold`，提高对比度

## 接上真实 Supabase 还缺什么

1. Supabase 项目 URL 与密钥（Service Role 或带 Auth 的 anon）
2. 在目标库执行 `supabase/migrations/20261114_sprint1_inventory.sql` 并启用 RLS
3. 将 `src/db/client.ts` 的 `getDb()` 换成 Postgres 客户端，保持同一服务接口
4. 用 `auth.uid()` 替换 `LOCAL_OWNER_ID`

当前环境无凭据，**未编造密钥**。

## 测试命令与结果

```text
npm run test:unit
# Test Files  4 passed (4) | Tests  19 passed (19) | 0 failed

npm run test:integration
# Test Files  1 passed (1) | Tests  6 passed (6) | 0 failed

npm run test
# Test Files  5 passed (5) | Tests  25 passed (25) | 0 failed

npm run lint
# 0 errors

npm run typecheck
# 通过（tsc --noEmit exit 0）

npm run build
# 通过（Next.js 16.4.6）
```

## 视觉检查（Playwright 截图）

| 截图 | 结论 |
| --- | --- |
| `/opt/cursor/artifacts/sprint1-workbench.png` | 布局 Flex/Grid 正常；概览数字为 `text-brand-primary` + bold + tabular-nums；演示数据有 Badge |
| `/opt/cursor/artifacts/sprint1-workbench-mobile.png` | 底栏壳层 fixed；主内容未重叠 |
| `/opt/cursor/artifacts/sprint1-inventory.png` | 真实 Lot（非演示冒充）；在库/预留/可用网格对齐 |
| `/opt/cursor/artifacts/sprint1-lot-detail.png` | 可用/待检分层清晰；放行表单 Label+Input |
| `/opt/cursor/artifacts/sprint1-receipt-form.png` | 表单三列网格自适应；确认按钮文案含重量 |
| `/opt/cursor/artifacts/sprint1-movements.png` | 流水列表数字 tabular-nums |

未发现文字溢出或主布局 absolute 叠放。曲线页未做（属 Sprint 3；规则已约定用 Recharts/ECharts）。

## 已知问题

- 工作台待办/最近活动仍为**标注的演示数据**（烘焙/杯测/订单属后续 Sprint）
- SQLite 为 Node 实验 API；生产应换 Postgres/Supabase
- 同进程 `BEGIN IMMEDIATE` 串行化并发；多进程部署需数据库行锁（Postgres `FOR UPDATE`）
- 本地单 owner 占位，无 Auth/RLS

## 规则补充落地（本轮 follow-up）

- 合并技术栈 / 小步快跑 / Loading 与业务错误提示等到 `.cursorrules` 与 `.cursor/rules/ui-ux-engineering.mdc`
- Sprint 1 页：细边框分区（减 Card Overload）、`StatusBadge` 状态色 token、入库/放行 Loading + `explainDomainError`
- 测试增至 **28 passed**（含 `domain-errors`）

## 下一步建议（Sprint 2）

烘焙批次状态机、领料/退料、实际投入产出、熟豆批次生成——仍走库存事务服务，不前端改余额。
