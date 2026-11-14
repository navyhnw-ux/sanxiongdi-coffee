# 三兄弟咖啡烘焙一体化管理平台

独立烘焙师 / 小型工作室用的生产—库存—经营管理 Web 应用（规格 V2.2）。

## 当前进度

### Sprint 0

- 设计系统、四级导航、工作台骨架
- 领域纯函数：可用库存、损耗、阶段指标、RoR

### Sprint 1（本轮）

- 供应商、生豆档案、Lot、默认仓位「主仓」
- 入库单草稿 → 过账、冲销；库存流水只追加
- 余额三层：实物 / 质量状态 / 预留；质量放行
- 本地 SQLite 持久化（可替换）；Postgres/Supabase 迁移 SQL 已提供
- 幂等键 + 并发预留集成测试

**尚未接入真实 Supabase**：当前环境无项目/凭据。接上需要：`SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`（或 anon + Auth）、执行 `supabase/migrations/20261114_sprint1_inventory.sql`，并把 `src/db/client.ts` 换为 Postgres 客户端。

## 本地运行

```bash
npm install
npm run dev
```

端口：`3847`。数据文件：`.data/sprint1.sqlite`（已 gitignore）。

## 检查

```bash
npm run test:unit
npm run test:integration
npm run test
npm run lint
npm run typecheck
npm run build
```

## UI 规则

见 `.cursorrules` 与 `.cursor/rules/ui-ux-engineering.mdc`（Tokens、shadcn、Flex/Grid、`tabular-nums`、曲线库约定）。
