# R8.2 P0-2：库存记账 Postgres 事务 / RPC 方案

> 状态：**已实现 migration + 云端网关**（`20261116_r82_inventory_rpc.sql`、`studioLedgerWrite`）；**仍不对线上 apply**。
> 规格：V2.2 / 审计项 P0-2。

## 问题

当前云模式：`withStudioDb` = 按工作室 pull 全量 → 内存 SQLite 跑领域服务 →（写路径）分表 upsert push。

风险：

1. push 中途失败 → 部分表已写、部分未写；下次 pull 得到不一致快照。
2. 余额表整行 upsert，后写覆盖；双设备并发可能复活库存。
3. SQLite 内幂等成功 ≠ Postgres 已完整落库。

## 目标裁决者

**云端库存 / 生产 / 订单关键写路径的最终裁决者必须是 Postgres 事务或单 RPC。**  
SQLite 仅用于：无凭据离线预览、CI、以及迁移完成前的只读缓存。

## 拟议 RPC 清单（按优先级）

| RPC | 覆盖操作 | 原子性要点 |
|-----|----------|------------|
| `post_goods_receipt` | 入库过账 | 单据状态 + `inventory_movements` append + `inventory_balances` |
| `reverse_goods_receipt` | 冲销 | 同上，符号相反 |
| `release_green_quality` | 质量放行 | 质量层数量迁移 + 流水 |
| `reserve_green` / `release_green_reservation` | 预留 / 释放 | 余额 reserved + 流水 |
| `roast_issue` / `roast_return` | 领料 / 退料 | 单据累计上限 + 批次行守恒 |
| `finish_roast_batch` | 完成烘焙 | 投入−产出−损耗勾稽 + 生成 pending 熟豆 |
| `post_blend` / `post_packaging` | 拼配 / 包装 | 质量门禁 + 扣减 + 产出 |
| `reserve_finished` / `post_shipment` | 成品预留 / 出库 | 可用 = released − reserved |
| `receive_return_qc` / `resolve_return_qc` | 退货待检 / 裁决 | **只动质量分层数量，不翻转整 Lot** |

约定：

- `SECURITY DEFINER` + `search_path = ''`；内部用 `private.is_studio_member` / `has_studio_role` 鉴权。
- 入参含 `studio_id`、`idempotency_key`；`UNIQUE(studio_id, idempotency_key)` 冲突转为幂等成功返回。
- 余额更新使用 `UPDATE … WHERE id = $1 AND updated_at = $2` 乐观锁，冲突返回 `CONFLICT`。
- 流水表只 append；禁止 UPDATE/DELETE（保持现有 trigger）。

## 过渡加固（RPC 未齐前）

1. 写路径顺序：先 append 流水，再写余额；失败可 `rebuildBalanceFromMovements`。
2. push 包带 `studio_revision`；冲突拒绝覆盖并强制重新 pull。
3. 读路径不 push（已在 `withStudioDb({ write:false })` / `studioApiRead` 落地）。

## 迁移策略

1. 每条 RPC 独立 migration 文件（`2026xxxx_r82_rpc_<name>.sql`）。
2. Route Handler 逐个切换：有凭据 → 调 RPC；无凭据 → 保留 SQLite 服务。
3. **不在本轮对线上 apply**；合并前由用户确认 migration 清单与远程 `schema_migrations` 对齐。

## 验收

- [ ] 两请求同时扣同一余额，仅一方成功；流水与余额可对账。
- [ ] push/RPC 失败时 API 返回明确业务错误，不向客户端声称已过账。
- [ ] 本地 SQLite 路径回归测试全绿。
