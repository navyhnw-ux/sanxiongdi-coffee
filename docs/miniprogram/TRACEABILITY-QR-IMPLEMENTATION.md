# 消费者追溯与跨端二维码实施方案

状态：部分实现 / 仍待数据库迁移、端到端测试和真实设备验证。仅限独立分支；不执行托管数据库迁移，不部署。

## 1. 当前代码审查结论

审查基准：分支 `codex/consumer-storefront-traceability-ui`，后续实现提交以该分支最新 HEAD 为准。

### 已核实的 SQLite 数据关系

- `finished_lots`：有 `id`、`owner_id`、`sku_id`、`lot_code`、`quality_status`、`on_hand_bags`、`production_run_id`、`created_at`、`updated_at`。
- `production_runs`：有 `owner_id`、`run_type`、`status`、`code`、`actual_good_bags`、`completed_at`。
- `production_inputs`：有 `production_run_id`、`line_no`、`input_kind`、`green_bean_lot_id`、`roasted_lot_id`、`quantity_grams`。
- `production_outputs`：有 `production_run_id`、`finished_lot_id`、`roasted_lot_id`、`quantity_bags`。
- `roasted_lots`：有 `owner_id`、`roast_batch_id`、`lot_code`、`quality_status`。
- `roast_batches`：有 `owner_id`、`batch_code`、`status`、`actual_input_grams`、`drop_output_grams`。
- `roast_batch_inputs`：有 `roast_batch_id`、`line_no`、`green_bean_lot_id`、计划/领用/退回克数；该表通过已按 owner 校验的烘焙批次限定工作室范围。
- `cupping_sessions`：有 `owner_id`、`roasted_lot_id`、`status`、`total_score`、`quality_decision`、`submitted_at`。
- `green_bean_lots` 通过 `profile_id` 关联 `green_bean_profiles`，档案包含 `origin_country`、`region`、`process_method`、`variety`。
- `products` 和 `skus` 是真实生产商品模型；`skus.product_id` 指向 `products.id`。

### 对上一轮代码的审查备注

1. `traceFinishedLotLineage` 使用的 `production_runs.completed_at / actual_good_bags`、`production_inputs.line_no / green_bean_lot_id / roasted_lot_id`、`roast_batch_inputs.line_no`、杯测字段均在当前 SQLite schema 中存在。
2. `finished_lots` 的 SKU 关联需要同时读取 `skus` 和 `products`，不能只把 SKU 名称当成完整商品档案。
3. 包装生产服务/API 已支持 `roastedLotInputs[]` 多行实际投入；Web/iPad 共用包装表单现已提供多批次选择、逐批克数、库存上限和投入总量校验。服务端仍是最终校验方：总克数必须等于合格袋净重总和加已登记损耗，批次必须放行且库存充足。成本单价仍沿用现有表单参数，尚未完成从真实烘焙成本自动回溯，因此不能把包装成本视为已完成自动核算。
4. `menu-catalog.ts` 是独立固定价目表；其 `productId / skuId` 不能直接等同数据库 `products.id / skus.id`。目前没有经过核实的显式映射，因此商品到真实生产批次的追溯展示应保持关闭，直到映射被明确配置和验证。
5. `MpGateway` / `MpPreviewStore` 仍是本地预览持久化方案，不得作为多实例 Vercel 正式订单或追溯码存储。
6. 现有内部成品批次谱系接口只用于工作台授权读取，不是匿名消费者接口。

## 2. 目标对象与二维码语义

追溯主对象是包装成品批次 `finished_lots`，不是订单。

首版采用“批次码”：同一 `finished_lot` 的多袋包装可共用一个码。数据模型预留单袋独立码：每个包装单元拥有不同随机令牌，但都关联同一 `finished_lot`。UI 和标签必须明确标注码类型，批次码不得描述为单袋唯一序列号。

二维码内容只携带短随机令牌，不放数据库 ID、订单号、顾客资料或生产内部信息。数据库只保存令牌的 SHA-256 哈希；原始令牌只在签发/导出时短暂返回。

## 3. 推荐数据表（迁移草案，尚未创建/应用）

### trace_codes

- `id TEXT PRIMARY KEY`
- `owner_id UUID/TEXT NOT NULL`
- `finished_lot_id TEXT NOT NULL REFERENCES finished_lots(id)`
- `code_hash TEXT NOT NULL UNIQUE`
- `code_type TEXT NOT NULL CHECK IN ('batch','unit')`
- `unit_sequence INTEGER NULL`
- `status TEXT NOT NULL CHECK IN ('active','revoked')`
- `public_policy_version INTEGER NOT NULL`
- `created_by TEXT NOT NULL`
- `created_at TIMESTAMPTZ NOT NULL`
- `revoked_at TIMESTAMPTZ NULL`
- 唯一约束建议：`(finished_lot_id, code_type, unit_sequence)`；批次码的 unit_sequence 固定 NULL，需用部分唯一索引防止一个成品批次重复签发多个有效批次码。

原始随机码建议至少 128 bit 随机熵，使用 URL-safe Base64 编码；不使用连续自增编号作为公开令牌。

### trace_print_jobs

- `id`、`owner_id`、`finished_lot_id`
- `template_key`、`template_version`
- `requested_quantity`、`generated_quantity`、`printed_quantity`
- `status`: queued / generated / partially_printed / printed / failed / cancelled
- `device_label`、`created_by`、`created_at`、`completed_at`
- `reprint_of_job_id`、`failure_reason`

打印记录与追溯码分离。补打复用原码，不重新签发令牌；打印失败不能导致已签发码重复生成。

### green_lot_trace_events 与 publication

沿用 `TRACEABILITY-DESIGN.md` 中的事件和发布审核草案。公开默认关闭；只有经过授权审核并发布的事件才进入公开 DTO。事件来源、证据链接、核验状态和撤回记录必须保留。

## 4. 跨端职责

### 网页工作台

- 包装批次列表中增加“追溯与标签”入口。
- 选择已完成且允许发布的 `finished_lot`。
- 选择批次码/单袋码、标签模板、数量。
- 生成标签 PDF，预览后下载/打印。
- 查看签发、打印、补打、撤销历史。
- 支持批量选择多个包装批次生成打印任务。

### iPad

- 包装完成后显示追溯标签快捷操作。
- 默认带入包装批次、可打印数量和模板。
- 现场确认后生成 PDF/打印任务。
- 第一阶段支持系统打印/PDF 分享；后续按实际采购型号接入厂商 SDK 或局域网打印协议。
- 续打必须定位失败页/未完成数量；补打复用原追溯码并写入补打日志。

### 微信小程序

- 扫码进入 `pages/trace/index`。
- 解析短令牌并调用匿名只读 API。
- 展示商品、包装批次、可公开的产地信息、已审核供应链事件、真实烘焙/杯测摘要。
- 缺失阶段显示“暂未记录”；未审核事件不展示。
- 不展示顾客、订单、价格、成本、库存数量、供应商联系人、内部 ID 和内部备注。

## 5. API 设计

内部工作台（必须走现有 studio 权限包装）：

- `POST /api/trace-codes`：签发码。请求只接受 finishedLotId、codeType、quantity、templateKey；服务端校验 owner、批次状态和可追溯资格。
- `GET /api/trace-codes?finishedLotId=...`：查询签发/打印状态。
- `POST /api/trace-codes/print-jobs`：创建标签文件/打印任务。
- `POST /api/trace-codes/:id/revoke`：撤销码。
- `GET /api/trace/finished-lots/:id`：现有内部只读谱系接口，保持工作台授权。

消费者匿名只读：

- `GET /api/mp/v1/trace/:code`
- 不接收 finished_lot_id、owner_id 或其他内部主键。
- 对无效、撤销、未发布、不可公开批次统一返回相同 404。
- 限流、恒定错误语义、避免枚举；不在响应中回传内部 ID。
- DTO 必须显式 allowlist，禁止直接序列化数据库行。
- 公开追溯仅在 SKU 显式映射、批次质量状态满足规则、公开快照已发布时返回。

微信小程序码由后端在配置微信小程序凭据后调用官方接口生成。密钥只保存在服务端环境变量，不下发客户端。未配置凭据前，开发环境先输出普通 HTTPS 追溯 URL 的 QR 标签用于测试，不宣称它是正式微信小程序码。

## 6. 标签模板和打印策略

第一阶段 PDF 模板：
- 40×60 mm 袋身标签：品牌、商品名、净含量、批次码、二维码、扫码提示。
- 60×90 mm 产品信息标签：在有真实资料时增加产地、处理法、烘焙/包装日期。
- 40×30 mm 内部生产标签：内部批次号和二维码，仅供仓储/生产，不作为消费者公开标签。

页面采用矢量 QR/SVG 或高分辨率二维码，打印前校验静区和最小尺寸；不把 QR 仅作为低分辨率截图。PDF 由服务器统一生成，网页和 iPad 共用同一模板渲染结果。首版不绑定特定打印机；后续实测型号后再适配蓝牙/局域网 SDK。

## 7. 实施门槛

1. 修正并测试内部谱系查询：多生豆、多烘焙批次、多熟豆投入、直接生豆投入、demo 数据排除策略、owner 隔离。
2. 完成菜单 SKU 与生产 SKU 的显式映射；未映射商品不允许显示“可追溯批次”。
3. 已完成包装多行真实投入关系保存与 Web/iPad 表单录入；表单已移除此前不可靠的固定熟豆单位成本 14（分/g）。包装服务现尝试从实际烘焙领料单价、退料克数和烘焙出豆重量推导熟豆单位成本；烘焙后拼配批次读取其生产输出单位成本。无法取得完整成本来源时返回 COST_UNAVAILABLE 并阻止包装，不再静默按 0 成本过账。包装扣减现已增加带库存下限的条件 UPDATE，并检查实际受影响行数；任一原料扣减失败会通过事务回滚整次包装。仍需通过真实数据夹具验证成本口径、云端快照并发行为及服务级集成测试。
4. 提交追溯码/事件/发布/打印记录迁移草案，完成 SQLite 与 Supabase schema 对齐检查。
5. 实现内部签发、撤销、PDF 标签和打印审计。
6. 实现匿名消费者 API 的限流、统一 404、字段白名单和安全测试。
7. 实现小程序追溯页面，再接入微信正式小程序码。
8. 在真实 iPad + 打印机上验证尺寸、扫描成功率、断线续打。

## 8. 明确不做

- 不修改 main，不合并 PR，不部署 Vercel。
- 不执行 Supabase migration / db push，不改生产数据库或环境变量。
- 不生成虚假的产地、采收、港口、运输、海关或杯测记录。
- 不把本地 JSON 文件预览存储当成生产级追溯码存储。
- 未核实真实 SKU 映射前，不把固定菜单商品绑定到任意生产批次。
