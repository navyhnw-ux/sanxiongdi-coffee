# 三兄弟咖啡烘焙一体化管理平台

独立烘焙师 / 小型工作室用的生产—库存—经营管理 Web 应用（规格 V2.2）。

## 当前进度

### Sprint 0

- 设计系统、四级导航、工作台骨架
- 领域纯函数：可用库存、损耗、阶段指标、RoR

### Sprint 1

- 供应商、生豆档案、Lot、默认仓位「主仓」
- 入库单草稿 → 过账、冲销；库存流水只追加
- 余额三层：实物 / 质量状态 / 预留；质量放行
- 本地 SQLite 持久化；Postgres/Supabase 迁移 SQL 已提供
- 幂等键 + 并发预留集成测试

### Sprint 2（本轮）

- 烘焙批次状态机：`draft` → `ready` → `roasting` → `awaiting_review` / `completed` / `cancelled`
- 新建烘焙分步、确认领料 / 退料（库存 `roast_issue` / `roast_return` 流水）
- 现场事件快捷键、实际投豆 / 下豆重量、完整度判定与熟豆批次生成
- 迁移：`supabase/migrations/20261115_sprint2_roast.sql`

**尚未接入真实 Supabase**：无项目凭据。接上时需执行 Sprint 1 + Sprint 2 迁移，并将 `src/db/client.ts` 换为 Postgres 客户端。

## 本地运行

```bash
npm install
npm run dev
```

端口：`3847`。数据文件：`.data/sprint1.sqlite`（已 gitignore）。

## 检查

```bash
npm run test
npm run lint
npm run typecheck
npm run build
```

## UI 规则

见 `.cursorrules` 与 `.cursor/rules/ui-ux-engineering.mdc`。
