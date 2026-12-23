# Vibe Pay 时长包查询候选

用户已提供 Lite、Pro、Business 的独立 outProductId。三个标识已作为 NOWPAY_LITE_PRODUCT_ID、NOWPAY_PRO_PRODUCT_ID、NOWPAY_BUSINESS_PRODUCT_ID 配到 Vercel 的 chatgpt/os-nowpay-membership-candidate Preview 分支（没有放入公开仓库）。实际 Merchant API 查询尚未执行。

## 服务端只读探针

POST /api/platform/billing/nowpay: JSON { "plan":"lite"|"professional"|"business", "kind":"catalog"|"own-entitlement" }。要求同源、已验证账号、平台权限。禁止请求指定商品、金额、买家、回跳或其他 API。权益探针使用当前服务端认证账号的 user.id 作为 external_buyer_id；响应不包含购买链接，且不写 OS 会员或订单。没有 purchase.create、核销、退款、自动扣款接口。

配置仅 Preview 指定分支、已确认 Staging Supabase URL；默认关闭。管理员自行在 Vercel 分支专属服务器 Secret 配置 NOWPAY_APP_ID、NOWPAY_APP_PRIVATE_KEY（PEM）、NOWPAY_ALIPAY_PUBLIC_KEY（PEM），不得复用冬夜来信项目凭据或访问其订单。当前只支持公钥 RSA2 模式，证书模式另行开发。确认该应用对应商户与商品且独立测试身份后，先授权 NOWPAY_QUERY_ENABLED=1 进行 catalog 探针。NOWPAY_CONSULT_ENABLED=1 是另一个独立开关；只读自有权益状态，不展示可能返回的购买入口。采购、真实资金操作和生产迁移未开放。即刻收接口调用签名与响应验签依据直连文档，使用 Node crypto SHA256-RSA，按原始响应对象字节验证，不重序列化。模拟测试不等价于真实支付宝联调。

查询成功仍按业务响应码、收费模式、销售状态、唯一月/年档位、人民币价格核验，金额不一致不视为匹配，Business 年包尤其需要后台实际确认。时长权益以服务端已验签的 ALLOW 与有效区间为准，不使用前端回跳结果。此候选不产生本地会员授权。之后必须先完成付费账户与工作室关联、原子幂等授权迁移、权益过期/取消/退款对账及实际商户验收，再实现真实购买入口和自动开通。

## V1.1 所有者购买准备页

隔离候选分支 `codex/v1.1-nowpay-verification` 增加所有者档位核对。服务端复核会话、当前工作室和在任 Owner。切换工作室后旧页面请求返回 403。用户仅提交套餐和周期，服务端通过已有环境商品映射和 Auth 用户 ID 派生支付宝请求。

`charge.query` 要求已验签响应、`ENABLED`、`ONE_TIME_DURATION`、唯一月/年档位及预期人民币价格。Business 年档必须返回 2998 元和档位 ID 才显示为已核对。开启隔离权益查询后，`purchase.consult` 仅查询当前账号，对应接口字段 `out_product_id` 和 `external_buyer_id`。页面使用自己的状态文案，未将查询结果视为本地订单或开通凭证。

实际商户复验需要在上述候选分支配置服务器专用凭据和三个商品 ID，并用获授权的测试账号查阅商户结果。自动开通、续费、退款及订单对账仍需商户事件和隔离验收。参见 [商品档位](https://aipay.alipay.com/docs/vibe-pay/nowpay/direct/api-list/charge_query.md) 和 [购买咨询](https://aipay.alipay.com/docs/vibe-pay/nowpay/direct/api-list/purchase_consult.md)。
