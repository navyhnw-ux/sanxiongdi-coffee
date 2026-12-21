# Stripe 订阅与 V1.2 发布验收

Stripe SDK 23.4.0 用于服务端 Checkout、Billing Portal、价格与发票核验、Webhook 原文验签。支付宝 Vibe Pay 仍使用原有时长包及产品 ID。Stripe 和 Vibe Pay 共用原 Supabase subscription 授权，工作室锁防止同时开通。内部长期授权保留。当前已有其它渠道 subscription 记录或 Vibe Pay 预绑定的工作室由运营先核对，避免双重收费。生产默认关闭 Stripe。

## 商户接入

1. 通过 Stripe 官方 MCP 完成 OAuth 并核实实际账号、卡支付能力和开户地支持的 CNY 商品价格。不得以其他币种代替。SDK 使用相同账号的受控测试密钥。预检执行 `node scripts/stripe-catalog.mjs test`，核对现有 Product 和 recurring Price 后才允许使用 `--create` 补足。脚本不会创建付款。正式商品的命令将 test 改为 live。查到重名或价格冲突先核对。
2. 应有三个 Product 和六个正价档位。Lite 39/398，Pro 99/998，Business 299/2998 元。月年周期都须为单期，测试和正式 ID 各自配置。Pro 仍推荐。
3. 在 Vercel Preview 独立配置 STRIPE_SECRET_KEY、STRIPE_ACCOUNT_ID、STRIPE_WEBHOOK_SECRET、STRIPE_PORTAL_CONFIG_ID 和六项 STRIPE_PRICE_{LITE,PRO,BUSINESS}_{MONTHLY,YEARLY}。STRIPE_RETURN_ORIGIN 使用该分支的 HTTPS 预览域名。生产只能使用正式数据库、正式域名及独立 live 密钥。Portal 须启用取消续费，关闭套餐调整。
4. 在对应 Supabase 项目部署 stripe-billing-v12 Edge 并使用独立随机 32 字节十六进制凭据。Web 的 STRIPE_RELAY_KEY 对应 Edge 的 STRIPE_EDGE_RELAY_KEY。部署用 Edge 路由自己的凭据，JWT 网关配置无需用到通用服务密钥。Web 只配置窄权限凭据，不配置 Supabase service_role。测试和生产密钥互不复用。客户会话进入工作室后以数据库的实时 Owner 身份为准。
5. 先验证同一账号、模式、六档价和 Portal，再建立 Webhook。正式路径为 https://app.tbcoffeeos.com/api/webhooks/stripe 。订阅 checkout.session.completed、invoice.paid、invoice.payment_failed、customer.subscription.created/updated/deleted、charge.refunded 和 charge.dispute.created。Preview 可用 STRIPE_BILLING_ENABLED=1 验证。生产启用还须另行批准并显式配置 STRIPE_LIVE_AUTHORIZED=1。

## 支付验收

从结账页面确认自动续费和明示金额，走 Stripe Test Mode 卡测试。测试首期、失败、续费、期末取消、过期、退款、争议、回调重放和乱序。核对客户、订阅、发票/CNY 金额及绑定的工作室。用 Stripe 验证至少一个正价成功结算，不能使用程序生成的测试事件代替。Webhook 允许重复投递并重新读取 Stripe，只有现行订阅、单个核定商品、足额银行卡实际扣款和当前账期匹配时才保存到期时间。部分退款和争议进入撤回及对账流程。旧事件不逆转新观察。账单异常保留审计，运营以 Stripe 发票、退款和结算报表核对实收。

截至本次候选，商户 OAuth 与 Test Mode 凭据未可用。Stripe 对接测试使用 SDK 签名样本、模拟 Stripe API 返回及真实 PostgreSQL，未创建真实或测试商户的 Product、Price、Customer、Session 或 Webhook 端点。付款入口仍处于关闭状态。

## 生产切换

生产当前 main 为 ba65771，部署 dpl_2fmCXNGC4Gmc4yN3LPaaetU3KXAe，定价页 HTTP 200。只读迁移对账确认生产历史已覆盖 28 个权威文件，本候选 39 个文件中尚有 11 个待执行。先复核备份保留与权限，并按 [发布清单](RELEASE-GATE.md) 从当前生产生成加密备份，在独立目标恢复核对 Auth、租户、库存、授权和迁移历史。在该恢复库演练全部待迁移文件，再按顺序部署到以正式参数单独构建的候选。保留原部署 ID 与回滚入口。如果支付遇到异常，先关闭付款入口，在已订阅用户所需的续费和对账维护窗口处理，避免丢失 Webhook 记录。

没有本次生产备份实际恢复的证据，生产迁移仍受用户指定的恢复门槛约束。隔离测试库的恢复不能替代生产备份恢复。E2E 与数据库测试、截图使用合成租户和数据。

- [Stripe Product 与 Price](https://docs.stripe.com/products-prices/manage-prices)
- [Checkout 订阅](https://docs.stripe.com/payments/checkout/build-subscriptions)
- [Stripe Webhook](https://docs.stripe.com/webhooks)
- [Stripe Billing Portal](https://docs.stripe.com/customer-management)
