# 会员支付渠道与隔离验收

Stripe SDK 23.4.0 用于服务端 Checkout、Billing Portal、价格与发票核验、Webhook 原文验签。支付宝 Vibe Pay 仍使用原有时长包及产品 ID。Stripe 和 Vibe Pay 共用原 Supabase subscription 授权，工作室锁防止同时开通。内部长期授权保留。当前已有其它渠道 subscription 记录或 Vibe Pay 预绑定的工作室由运营先核对，避免双重收费。生产默认关闭 Stripe。

## 商户接入

1. 通过 Stripe 官方 MCP 完成 OAuth 并核实实际账号、卡支付能力和开户地支持的 CNY 商品价格。不得以其他币种代替。SDK 使用相同账号的受控测试密钥。预检执行 `node scripts/stripe-catalog.mjs test`，核对现有 Product 和 recurring Price 后才允许使用 `--create` 补足。脚本不会创建付款。本轮不创建正式商品。查到重名或价格冲突先核对。
2. 应有三个 Product 和六个正价档位。Lite 39/398，Pro 99/998，Business 299/2998 元。月年周期都须为单期，测试和正式 ID 各自配置。Pro 仍推荐。
3. 在 Vercel Preview 独立配置 STRIPE_SECRET_KEY、STRIPE_ACCOUNT_ID、STRIPE_WEBHOOK_SECRET、STRIPE_PORTAL_CONFIG_ID 和六项 STRIPE_PRICE_{LITE,PRO,BUSINESS}_{MONTHLY,YEARLY}。STRIPE_RETURN_ORIGIN 使用该分支的 HTTPS 预览域名。生产只能使用正式数据库、正式域名及独立 live 密钥。Portal 须启用期末取消续费（at_period_end），关闭套餐调整。
4. 在对应 Supabase 项目部署 stripe-billing-v12 Edge 并使用独立随机 32 字节十六进制凭据。Web 的 STRIPE_RELAY_KEY 对应 Edge 的 STRIPE_EDGE_RELAY_KEY。部署用 Edge 路由自己的凭据，JWT 网关配置无需用到通用服务密钥。Web 只配置窄权限凭据，不配置 Supabase service_role。测试和生产密钥互不复用。客户会话进入工作室后以数据库的实时 Owner 身份为准。
5. 先验证同一账号、模式、六档价和 Portal，再建立 Webhook。正式路径为 https://app.tbcoffeeos.com/api/webhooks/stripe 。订阅 checkout.session.completed、invoice.paid、invoice.payment_failed、customer.subscription.created/updated/deleted、charge.refunded 和 charge.dispute.created。Preview 可用 STRIPE_BILLING_ENABLED=1 验证。生产启用还须另行批准并显式配置 STRIPE_LIVE_AUTHORIZED=1。

## 支付验收

从结账页面确认自动续费和明示金额，走 Stripe Test Mode 卡测试。测试首期、失败、续费、期末取消、过期、退款、争议、回调重放和乱序。核对客户、订阅、发票/CNY 金额及绑定的工作室。用 Stripe 验证至少一个正价成功结算，不能使用程序生成的测试事件代替。Webhook 允许重复投递并重新读取 Stripe，只有现行订阅、单个核定商品、足额银行卡实际扣款和当前账期匹配时才保存到期时间。部分退款和争议进入撤回及对账流程。旧事件不逆转新观察。账单异常保留审计，运营以 Stripe 发票、退款和结算报表核对实收。

截至本次候选，商户 OAuth 与 Test Mode 凭据未可用。Stripe 对接测试使用 SDK 签名样本、模拟 Stripe API 返回及真实 PostgreSQL，未创建真实或测试商户的 Product、Price、Customer、Session 或 Webhook 端点。付款入口仍处于关闭状态。

## 集成和回退

本分支基于 #66，选择性复用 #42 的 374a679。不要重复合入原分支。只处理 OS 工作室会员，不涉及微信商城实物订单。价格来自商业套餐表，Stripe 使用服务端映射的 CNY recurring Price，关闭 Checkout 自动换汇。产品应标注 coffee_product 为 coffee_os_lite、coffee_os_pro 或 coffee_os_business。未标注时严格匹配 Coffee OS Lite、Coffee OS Pro、Coffee OS Business。

- 购买页使用 /pricing 选择套餐。POST /api/studio/membership/stripe 要求已验证的当前工作室所有者、同源请求和 x-expected-studio-id。checkout 只接收 action、plan、period、consent。status 和 portal 只接收 action。管理或取消续费在 /settings/studio/membership。平台对账在 /platform/billing。
- 支付宝沿用 charge.query 和 purchase.consult。仅在独立 Preview 受控核验。查询无权益时不自动预绑定或锁定 Stripe。已有预绑定的时长包才可按验证结果同步。未开放新购。服务端 NOWPAY_VERIFIER_KEY 与隔离工作函数 NOWPAY_VERIFIER_KEY_SHA256 应对应，发布既有函数前先核对配置。
- 依赖 #42 原迁移 commercial_member_limits → commercial_operations → stripe_billing。按远端迁移名和内容核对，禁止重跑。第一项涉及既有套餐配置和成员上限，须先对比现有值。生产仍需备份、隔离恢复、全库差异检查与审批。本次未在生产应用迁移。
- 首选 STRIPE_CHECKOUT_PAUSED=1 停止新建结账，保留已订阅客户的取消入口、回调和对账。Stripe 已发出的未过期 Session 需在商户后台逐笔核对和关闭。保留账本与权益表，核对所有待处理事件后再回退应用版本。不可回滚到丢失 Webhook 的部署而放任续费继续。
- 对账以发票、扣款及退款明细为准。部分退款、争议、所有权改变及手工授权冲突需要运营核对，不能按事件条数合计收入。跨账期退款与争议按原发票进入平台的旧状态记录，不覆盖最新已付账期。

## 验证记录

本次在 Supabase Staging 核对三项迁移已存在，普通 authenticated 无权调用写入 RPC。运行 scripts/check-stripe-billing.sql，在同一事务创建隔离账号与工作室、核对双向渠道排斥、重放、过期观察、续期、退款和租户隔离，再回滚。复查测试客户绑定及六个事件均无残留。数据为合成事件，数据库为托管 PostgreSQL。自动化另覆盖签名篡改、工作室切换、跨来源请求、未确认自动续费、价格和产品不匹配、Portal 模式、停购后取消、写入失败重试。商户 Test Mode、真实支付及生产数据库均未执行。

- [Stripe Checkout](https://docs.stripe.com/payments/checkout/build-subscriptions)
- [Webhook 签名](https://docs.stripe.com/webhooks/signature)
- [订阅管理](https://docs.stripe.com/customer-management)
