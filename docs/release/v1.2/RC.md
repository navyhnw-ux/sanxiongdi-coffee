# V1.2 商业运营候选

基线为 PR #40 的 0990944，已包含 #37–#41。main 仍为 ba65771。本分支仅用于隔离验收。

## 微信网关

旧 QA 配置仅覆盖 codex/release-sprint。V1.2 在 Vercel Preview 单独设置 MP_CLOUD_GATEWAY_URL、MP_QA_ENTRY_KEY 和 MP_QA_PUBLIC_READ_KEY。入口与服务端凭据分别随机生成，均为 32 字节。Staging 的 mp-gateway-v12 复用原网关处理函数，部署时将 STAGING_KEY_SHA256 替换为服务端凭据十六进制文本的 SHA-256 摘要（不含换行）。未替换则拒绝所有访问。仅允许 Staging 的 qa- 店铺。原 Edge 和旧分支均不修改。回滚时先移除 V1.2 部署的访问，再撤销该函数和三项分支配置。

Staging Edge v1 实测未授权目录 403，授权目录 200、无会话 me 401。店铺关闭，目录为空。网关与域测试 72 项、小程序 28 项通过。体验测试用受控请求头 X-MP-QA-Entry-Key，禁止把凭据打包到客户端。

目录、扫码参数和详情页只认原七款。详情图以经人工审核无价格的 HTTPS 目录 TARO_APP_DETAIL_ROOT 加商品 ID 加 01.webp 至 06.webp 接入。未配置时沿用示意图。原始 42 张图片待核实，售价取服务端。微信支付关闭。

## 配额与迁移

144db34 的 CI 50642538223 通过。Preview 入口实测无凭据 401，带入口凭据目录与首页 200，未登录 me 和 orders 401。H5 与 weapp 编译成功，未上传微信。

- Staging 对账发现缺失 mp_order_positive_price，已按仓库原文件补齐（20261220151811），既有订单行未改。commercial_quotas（本地 20261220160000，Staging 20261220151812）新增私有计数及触发器。生产未操作。
- 本地 PostgreSQL 16 与 Staging 跑通 scripts/check-commercial-quotas.sql，覆盖跨工作室、Free 10 款、每月 10 锅、伪造日期、重复写入、Business 第四个工作室、到期超额保留、导出权限。独立 PostgreSQL 两个事务争抢第十锅，一次成功，一次被拒，最终十条。原 Auth V3、连接历史 PostgreSQL 脚本通过，会员和云端相关单测 60 项通过。
- 计量口径为当前生豆档案数和北京时间当月新建烘焙批次数，删除或取消烘焙不返还月额度。工作室按有效 Owner 关系计数，受邀普通成员不占所有权额度。试用不扩容，正式和内部 Business 提供三席，各工作室独立授权。历史工作室不清理。新增商业模块写入限制覆盖多仓、配方、成本、盘点、生产、客户和订单。该清单不代表完整功能矩阵已验收。
- 回退先切回前一候选应用，保留计数和订单正价保护，数据库问题通过新的前向迁移修正。不得回灌旧库。

## 销售岗位和称重台

3342258 的 CI 50643000234 通过。新增 counter_sales_role（本地 20261220161000，Staging 20261220152335）。销售员复用成员、邀请和订单事务，仅开放授权收银入口，不授予通用生产写入。门店快照读取工作室已启用且与官方规格匹配的映射，无需开通微信销售。跨店铺存在冲突映射时不提供。库存按放行量与实存较小值扣除预留。保留原有浏览器价目核对，未同步的价目会拒绝结算。

本地 PostgreSQL 与托管 Staging 的 scripts/check-sales-counter.sql 通过。真实事务覆盖邀请销售员、跨工作室拒绝、生产拒绝、销售改价拒绝、建单预留发货重试、末袋扣减、销售统计以及移除后的旧会话。脚本自动回滚。角色和路由相关测试 212 项通过。iPad 增加明确批次选择、手工标签预览、系统打印入口及当日已完成新单统计，打印机和秤未做真机验证。

H5 Chromium 390×844 连接分支 Preview，通过受控请求头查目录 200，确认七款。扫码参数 rock_blend_1 未上架返回 404，详情禁止下单并隐藏历史价目。截图见 evidence/h5-*.png。未使用微信真机。

## 浏览器和设备对比

cc4b7aa 的 CI 50643455207 通过。Chromium 登录托管 Staging 测试账号通过，Web 显示 Pro 额度和用量。iPad 横屏在 1194×834 下选择末袋、手动称重 227g、展开标签预览。加到两袋或断网均禁用结算。恢复网络后建单 201、确认 200、预留 200、发货 201，重载保持已完成且不得重复结算。数据库复核仅一单一次发货，实存、放行与预留均为零。实际资金交易为零。截图 ipad-receipt 为返回成功后、库存统计刷新前的瞬间，后续提交在刷新中隐藏旧统计并禁用下一单。

新增 machine_comparison（本地 20261220162000）。Web 和 iPad 共用设备曲线，叠加最近 12 批中的任一历史批，每批最多 300 点。RoR 使用采集值，阶段使用已有事件计算。每 15 秒更新设备列表、每 5 秒更新曲线。模拟采样仅供视觉验收。scripts/check-machine-telemetry-postgres.sql 已增加跨工作室与授权批次对比断言，本地和托管 PostgreSQL 均通过。

## 权益核验、平台运营和真实数据库验收

8cee8ab 的 CI 50643901360 通过。Staging machine_comparison 版本 20261220152801。托管 Preview 的 Chromium 在 Web 和 iPad 横屏下完成两批模拟曲线叠加，见 evidence/web-curve.png 和 ipad-curve.png，未认证任何真实机型。

- commercial_operations（仓库 20261220163000，Staging 20261220153400）增加私有权益核验记录、反馈与平台审计。普通成员无权看付款人的记录，也无权管理反馈。平台反馈开关独立于支付开关。接口限制同源、活动工作室和实时权限。每人每小时最多五条反馈。
- 仅分支 Preview 可选用 Staging 的 nowpay-consult-v12。部署时用专用服务器凭据的 SHA-256 十六进制摘要替换 VERIFIER_KEY_SHA256，不存原文。匿名探测返回 403。三项 NOWPAY_QUERY_ENABLED、NOWPAY_CONSULT_ENABLED、NOWPAY_SYNC_ENABLED 均保持关闭。开启前必须单独复核商户配置及商品归属。回退先关闭三项开关，撤销中继凭据，切回前一候选，保留审计和历史权益。
- 商品 ID 固定匹配，外部购买人取已验证 Auth UUID。仅可信服务端可提交验签后的有效期，绑定购买前的工作室与买家，重复结果不续期，异常进入核对列表。purchase.consult 不提供资金订单号，核验记录不可当作收款凭证。无商户凭据，未实查真实商品、Business 年付、资金订单及退款。未生成付款请求。数据库使用模拟核验结果测试，真实收款关闭。
- Node 22 生产构建和 TypeScript 通过，ESLint 零错误、三条原有警告。商业接口和计费相关六个测试文件 24 项通过。独立 PostgreSQL 16 以 ON_ERROR_STOP 和 connection_history=true 重跑 check-auth-v3-postgres、check-machine-telemetry-postgres、check-commercial-quotas、check-sales-counter、check-commercial-operations 五组 SQL，全部通过。托管 Staging 的商业运营事务脚本亦已通过并回滚。
- Staging 只读迁移比对 41 条历史覆盖 36 个仓库文件。仓库校验清单见 migrations.sha256。仅比对迁移映射，不能替代上线前生产预检。
- scripts/verify-v1-batch-local.mjs 在独立 Auth、PostgREST、PostgreSQL、Next 和 Chromium 中用同一合成批次完成入库 10000g、领料 5000g、出炉 4200g、杯测放行、包装放行 4 袋。iPad 幂等出库后剩 3 袋，小程序网关履约后剩 1 袋。末袋并发中网关取得唯一预留，iPad 未超卖。两端重复与取消后实存、放行、预留为 1、1、0，账本吻合。消费者身份为测试夹具。未进行真实微信登录或扣款。
- scripts/verify-v3-storefront-local.mjs 首次跨店验证遇到本地 JWT 过期导致 503。仅重新签发隔离容器的短效令牌，复跑四项通过，包括跨店目录、公开溯源快照、匿名 RPC 拒绝、跨店订单和刷新拒绝。

## 试用、自助账户和平台隔离

分支 Preview 为 https://sanxiongdi-coffee-beta-git-codex-9686e4-navyhnw-2080s-projects.vercel.app/login 。b747e5e 的 GitHub Actions 50711166153 通过（119 个文件、565 项测试，小程序 28 项和预检 5 项），Vercel DUN9HCLyeANPM9i8DqitaJ5xdBgf 构建成功。最终 SHA 的检查结果以 PR #42 为准。

- 实测托管 Preview 和 Staging。Owner 反馈写入 200，平台接口 403，过时工作室 409，Business 年付查询因关闭返回 503 NOWPAY_DISABLED。反馈截图 web-feedback.png。次日 iPad 截图 ipad-after.png 显示已无可售批次、未连接秤且结算禁用，当日新单已归零。
- 隔离数据库与 Mailpit 中，恢复本地邮件模板服务后完成自主注册、邮件确认、待审批拦截、驳回重提、重复审批、两工作室隔离、错误邮箱拒绝、受邀注册、并发接受、岗位越权拒绝和密码找回。重置链接需手动确认，重置会话已注销，新密码登录成功。仅操作临时测试账号。脚本 scripts/verify-auth-v3-browser.mjs。
- 试用 RPC 的旧返回值无 usage，原页面直接更新会丢失用量。修复为同一身份和工作室回读最新授权，二次核对工作室，实测 Free 1 人、试用 15 人，路由相关单测 9 项通过。
- scripts/check-auth-v3-postgrest.mjs 用真实 Auth、PostgREST 和 PostgreSQL 验证 4 次并发审批仅一个工作室，平台管理员无业务行访问，Free、到期和 Lite 拒绝第二席，Pro 5 席并发争抢最后一席仅一个成功。5 次并发接受只生成一个成员，暂停后原 Token 被拒绝，重复接受不能恢复。历史读取和导出保留，内部 Business 由独立平台角色授予。
- Staging 的本轮合成门店已关闭、工作室已归档、专用测试规格映射已清除、反馈已结案、会员已撤销。两个合成账号已禁用，复核活动会话和设备均为零。库存流水仅允许追加，保留两条合成流水及相关历史。没有关闭约束或操作生产。

## 价目、后台和体验包预检

70e211e 通过 GitHub Actions 50711969450，主项目 567 项、小程序 28 项、发布预检 5 项。Preview 登录和定价页 200，受控目录与首页 200，未带 QA 入口的目录 401，未登录 me 和 orders 401。

- Chromium 隔离实测四档月付及年付金额、四张卡片同为 1px 边框、仅 Pro 带推荐标签。390、834、1194、1440px 宽度均无整页水平溢出。隔离平台管理员关闭并重新开启反馈，控制项切换成功。见 evidence/annual.png、monthly.png 和 platform.png。
- 早期截图 ipad-after、ipad-counter、ipad-receipt 展示了未绑定商品仍列出静态价格的问题。最新证据见 evidence/ipad-unbound.png。无库存映射或无有效报价时不显示静态价格，报价和结算共用同一校验，价格、单位、净含量及商品与 SKU 绑定均须一致。客户端旧价目与云端冲突时仍拒绝交易，需同步后再售。加载中不再提示角色不足。
- 三组 iPad 测试 18 项、针对性 ESLint、TypeScript、Next 生产构建通过。scripts/verify-auth-v3-browser.mjs 使用真实本地试用账号打开横屏销售台，断言商品列表没有回退金额且结算禁用。注册、邀请、密码找回复测通过。
- 小程序发布防护 6 项通过。体验版实际预检按预期中止，缺少 MP_APPROVED_API_ORIGIN 和 MP_APPROVED_APPID。仓库包含格式有效的 AppID，仍需与微信后台及合法域名核对。Vercel QA 入口需要独立请求头，不能作为面向消费者的公开体验 API。禁止把 QA 凭据写入体验包。

## 出库毛利和消费者溯源

4a63482 的 CI 50712728808 通过，主项目 568 项，小程序 28 项，发布防护 6 项。新增 shipment_margin（本地 20261221023000，Staging 20261221021618）。Staging 现有 42 条历史映射至 37 个仓库迁移。校验清单已刷新。仅追加只读函数，回退时恢复前一应用并保留历史数据。需要停用分析时可单独撤销 authenticated 对 public.shipment_margin_v12(uuid,date) 的执行权。

- /commerce/margin 按北京时间和出库时间汇总人民币商品行金额，包含未收款订单，按对应成品批次的当前成本计算出库毛利。未扣除退货、运费、税费或其他费用，不能作为净利润或收款凭证。零成本、缺成本或成本币种不一致时不估算汇总毛利。仅 Owner 和 Manager 且具有有效 Pro、Business 或内部授权可读。无客户或订单身份字段。
- 本地 PostgreSQL 与 Staging 的 check-sales-counter.sql 验证权限、跨工作室、撤销授权、月界、成本缺失、已知成本和发货重放。迁移对齐测试 6 项通过。生产构建、TypeScript 和变更文件 ESLint 均通过。
- Node 22 使用 --experimental-transform-types 执行 scripts/verify-v1-batch-local.mjs，RC_TEST_LAST_BAG=1。隔离 PostgreSQL、GoTrue、PostgREST、Chromium 和小程序 Edge 处理器复测通过。入库 10000g → 领料 5000g → 出炉 4200g → 杯测放行 → 包装放行 4 袋 → iPad 出库 1 袋 → 小程序履约 2 袋 → 末袋竞争与取消后余 1 袋。门店 58.00 元和小程序 91.60 元合计 149.60 元，三袋成本 68.10 元，出库毛利 81.50 元，重放及取消没有重复计入。截图见 evidence/web-margin.png。
- 同一批次由工作室人员经网关发布，经无登录消费者接口读取，仅有品名、包装批号、包装时间、公开事件。撤销后原码 404。真实销售价格、消费者微信登录、印刷标签扫码和真机网络仍需验收。
- 测试使用合成的产品、BOM、顾客、成本和开单金额，网关由隔离身份驱动，业务读写、事务和查询使用真实数据库。截图 v1- 前缀沿用旧脚本名，均为此次 V1.2 回归。页面左上工作室名称可能仍在加载，毛利值另有数据库与 UI 断言。

## 发布边界

本候选可在隔离环境评审。商户真实商品和权益、支付订单同步及异常对账、商业矩阵逐模块验收、七款正式库存及价格、42 张详情图、托管微信登录及履约、真实 iPad 和微信设备均未全部验证。保留生产不变。生产合并、生产迁移、实收、微信发布和域名切换各自需要单独批准。
