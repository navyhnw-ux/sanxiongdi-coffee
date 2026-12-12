# iPad 同批豆联调前提

基线仍是 `ccf19fe`。不并 PR #23。统一豆款 ID 尚未在 Issue #18 给出，适配点是 `src/lib/tablet-catalog-adapter.ts` 的空映射。在清单到达前，只接受官方菜单 `productId`。

同一批豆要走完「烘焙 → 放行 → 称重销售 → 出库」，需要下面这些已经存在的接口，以及对应数据。支付保持 `offline_pending` / 待商家确认。

| 步骤 | 现有接口 | 数据前提 | 责任 |
| --- | --- | --- | --- |
| 登录并选择工作室 | `GET /api/studio/memberships`、`POST /api/studio/active` | 测试成员具备烘豆师或管理角色 | Codex 提供 Staging 账号 |
| 生豆入库 | `GET /api/green-bean-lots`、`GET /api/locations`、`POST /api/goods-receipts` | 生豆批次和仓位属于该工作室；幂等键由平板保存 | 平板已接；库存事务在服务端 |
| 领料 | `POST /api/roast-batches/:id/issue` | 批次状态为待烘，且已有投料行 | 平板已接 |
| 烘焙完成与杯测放行 | 现有烘焙完成接口、`PATCH/POST /api/cupping-sessions/:id` 与 `/submit` | 已评分后才能放行熟豆 | 平板已接提交；会话 NOT TESTED |
| 包装成品 | 现有包装页调用的生产接口 | 熟豆已放行，包装规格已建 | 沿用原页面 |
| 商品可售 | `GET /api/studio/mp-catalog/mappings` | 官方 `productId`/`skuId` 绑定内部 SKU，且有已放行成品袋数 | BLOCKED：Staging 目录 503、启用映射为 0。统一 ID 未公布 |
| 称重销售建单 | `POST /api/orders` | 顾客、内部 SKU、官方价。请求号目前只写在备注 | BLOCKED：接口无幂等键。请接受 `Idempotency-Key` 并返回原单 |
| 预留与出库 | `POST /api/orders/:id/reserve`、`POST /api/shipments` | 已放行且可售袋数不少于订购袋数；这两步已有幂等键 | 平板已接 |
| 顾客追溯 | `GET /api/mp/v1/trace/:code` | 已签发的 22–32 位短码 | 扫码预览已接；真机 NOT TESTED |

平板不创建第二套库存账本，也不在缺少映射时编造可售库存。
