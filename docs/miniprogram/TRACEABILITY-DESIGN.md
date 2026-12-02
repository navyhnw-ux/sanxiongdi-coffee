# 消费者批次追溯设计（实施前审查稿）

状态：设计稿 / 待评审。仅供独立分支开发；不是已上线能力，不执行数据库迁移。

## 1. 目标与边界

消费者扫描包装二维码后，查看这一包咖啡的真实批次档案。追溯主键应指向包装产生的成品批次（finished_lots），而不是订单。一个成品批次可追溯到多个熟豆批次，再追溯到多个烘焙批次和生豆 Lot。拼配必须保留多原料关系。

公开页面只展示经过审核、允许公开的字段。不得返回顾客姓名、电话、地址、订单金额、内部成本、供应商联系人、工作室内部备注或内部身份信息。不存在的数据不生成假节点，显示“暂未记录”或不展示。

## 2. 已有数据模型（从当前分支代码核实）

| 环节 | 已有表 / 关系 | 已有字段或关系 | 当前缺口 |
|---|---|---|---|
| 生豆档案 | green_bean_profiles | origin_country、region、process_method、variety、name | 无庄园/农场、采收季、海拔、采收日期等专门字段 |
| 生豆批次 | green_bean_lots | profile_id、supplier_id、supplier_lot_code、received_date、moisture_percent、density_value | 无采摘、处理站、出口港、船运等事件 |
| 烘焙 | roast_batches | batch_code、status、machine_id、operator_name、计划/实际投豆、出豆量 | 已有批次事件，但公开字段需白名单 |
| 烘焙投入 | roast_batch_inputs | roast_batch_id、green_bean_lot_id、planned/issued/returned grams | 已支持一炉多个生豆 Lot |
| 熟豆批次 | roasted_lots | roast_batch_id、lot_code、quality_status、on_hand_grams | 已关联烘焙批次 |
| 杯测 | cupping_sessions | roasted_lot_id、roast_batch_id、status、total_score、quality_decision、submitted_at | 仅公开已提交且经公开策略审核的数据 |
| 配方/拼配 | recipe_versions、recipe_ingredients | recipe 版本与 green lot / roasted lot / SKU 关系 | 配方含内部信息，不能直接公开 |
| 包装生产 | production_runs、production_inputs、production_outputs | 包装运行、熟豆投入、finished_lots 成品输出 | 需要从输出成品 Lot 反查实际投入 |
| 成品批次 | finished_lots | sku_id、lot_code、quality_status、on_hand_bags、production_run_id | 无单袋序列号/公开追溯码 |
| 当前追溯服务 | trace-service.ts | 订单→出库→finished lot→生产运行→熟豆→烘焙→生豆 | 以订单为入口，含客户节点，不可直接暴露给匿名消费者 |

### 重要结论

1. 内部链路已覆盖生豆 Lot → 烘焙批次 → 熟豆 Lot → 包装生产运行 → 成品 Lot，且能表达多生豆投入。
2. 当前 traceOrderChain 是内部订单链路，禁止直接作为匿名消费者公开接口。
3. 生豆采摘和国际物流没有专门结构化事件表；不能把入库日期伪装成采摘日或港口到达日。
4. menu-catalog.ts 是固定售价清单，未与 products / skus 的生产档案建立稳定映射；需显式 SKU 映射，不得按名称猜配。
5. 小程序仍是技术预览；MpGateway / MpPreviewStore 使用本机文件持久化，不适合 Vercel 多实例正式订单/追溯数据。

## 3. 推荐关联路径

```
公开追溯码
 -> finished_lots（包装成品批次）
 -> production_runs（run_type = packaging）
 -> production_inputs（一个或多个 roasted_lot_id）
 -> roasted_lots
 -> roast_batches
 -> roast_batch_inputs（一个或多个 green_bean_lot_id）
 -> green_bean_lots
 -> green_bean_profiles
```

杯测通过 roasted_lots / roast_batches 关联。包装前拼配、烘焙前拼配等情况需要沿 production_inputs、recipe_ingredients 和实际 roast_batch_inputs 的实际投料关系展开；不能只展示配方计划比例并称为实际投料。

## 4. 新增数据的最小设计（待确认后再迁移）

### 4.1 单袋码与批次码

建议增加 trace_codes：
- id：内部 UUID
- code_hash：随机高熵追溯码哈希；数据库不保存可枚举的连续码
- finished_lot_id：关联 finished_lots
- status：active / revoked
- created_at、revoked_at
- public_policy_version

一批包装可打印多个独立码；首期也可一个码对应一个 finished_lot 批次，但 UI 必须明确这是“批次追溯”，不可声称识别到单袋独立序列号。

### 4.2 产地与物流事件

建议增加 green_lot_trace_events：
- id、owner_id、green_bean_lot_id
- event_type：harvest / processing / drying / grading / export / port_departure / transit / port_arrival / customs_release / warehouse_receipt / other
- occurred_at（实际发生时间，可空）
- location_label（公开地点）
- title、public_description
- source_type、source_label、evidence_url（可选）
- verification_status：unverified / verified / rejected
- visibility：private / public
- created_by、created_at、updated_at

不要把物流事件塞入 green_bean_lots.notes；结构化事件可审计、排序和撤回公开。

### 4.3 公开发布审核

建议独立 trace_publication（或等价字段）：
- entity_kind + entity_id
- status：draft / published / withdrawn
- approved_by、approved_at
- public_snapshot_version

默认私有。只有审核通过的数据进入公开 DTO。事件修订应保留审计记录；撤回后匿名接口立即隐藏。

## 5. 匿名消费者 API 合约（建议）

- GET /api/mp/v1/trace/:code
- 不要求消费者登录；只接受随机追溯码。
- 限流、防枚举；无效码返回统一 404。
- 服务端通过 code_hash 找到 finished_lot，再沿真实外键读取关系。
- 只返回公开 DTO：商品名称（经 SKU 映射）、包装批次码（可脱敏）、包装日期（有真实来源才显示）、产地/处理法（有数据才显示）、已审核物流事件、实际烘焙批次公开信息、已审核杯测摘要、包装批次信息。
- 不返回内部数据库 ID、owner_id、客户/订单、成本、库存数量、供应商联系人、未审核备注、私有文件。
- 不允许客户端传 finished_lot_id 或任意数据库 ID 作为公开查询入口。

建议响应结构：

```ts
type PublicTraceResponse = {
  product: { name: string; skuLabel?: string };
  packageBatch: { displayCode: string; packedAt?: string };
  origin?: { country?: string; region?: string; process?: string; variety?: string };
  timeline: Array<{
    key: string; stage: string; title: string; occurredAt?: string;
    location?: string; description?: string; verification: "verified";
  }>;
  cupping?: { score?: number; notes?: string[]; assessedAt?: string };
  completeness: { recordedStages: number; totalStages: number };
};
```

响应只含已审核且公开的 timeline 事件；缺失节点由 UI 提示“该环节暂未提供记录”，不伪造时间和地点。

## 6. 小程序交互建议

- QR 入口：/pages/trace/index?code=...；扫码后直达包装批次。
- 首屏：商品名、产地（有记录才显示）、批次编号、追溯完整度。
- 时间轴：产地与处理 → 国际运输 → 到店/入库 → 烘焙 → 杯测 → 包装。
- 每个节点标注“已核实”或“信息待核实”；公开时间只使用实际 occurred_at。
- 缺数据时显示“该环节暂未提供记录”，不显示预设日期、不自动补全物流。
- 页尾说明追溯信息来源和更新时间。

## 7. 实施顺序与验收门槛

1. 建立 SKU ↔ products/skus 的显式映射，解决固定菜单与生产商品模型脱节。
2. 完成 finished_lot → packaging run → roasted lot → roast batch → green lot 的只读查询服务，覆盖预烘焙/后烘焙拼配与多原料。
3. 增加追溯码与公开发布机制；迁移先写草稿并做本地 SQLite / Supabase schema 对齐审查，不直接推送托管库。
4. 增加生豆供应链事件录入与审核 UI；国际物流接入必须有真实来源。
5. 新增匿名消费者 API，完成授权隔离、枚举防护、脱敏和测试。
6. 最后接入小程序扫码页和商家打印二维码流程。

验收至少包括：多生豆拼配追溯、单一生豆多炉次追溯、多个包装批次、撤回事件不可见、未审核事件不可见、无效码不泄露存在性、匿名接口无客户/订单隐私、缺失事件不生成假节点。

## 8. 本稿明确不做

- 不执行 Supabase migration / db push。
- 不改生产数据库，不改 Vercel 环境变量，不部署。
- 不把本机文件预览存储视为正式持久化。
- 不创建假庄园、假采摘日期、假港口事件、假杯测分数或假物流状态。
- 不用订单物流状态代替咖啡本身的生产追溯。
