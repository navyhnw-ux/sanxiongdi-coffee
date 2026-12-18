# 会员账单测试回调

测试接收器默认关闭。只在隔离验收环境中设置 `BILLING_SANDBOX_ENABLED=1`、随机的 `BILLING_SANDBOX_WEBHOOK_SECRET`（至少 32 字符）和单独、可持久化的 `BILLING_SANDBOX_LEDGER_PATH`。SQLite 文件所在目录须存在，且应仅验收服务身份可访问。

`POST /api/billing/sandbox/webhook` 接受严格校验的 CNY 测试事件。签名为 `HMAC-SHA256(secret, timestamp + "." + rawBody)` 的小写十六进制值，分别用 `X-Sandbox-Timestamp`（Unix 秒）和 `X-Sandbox-Signature` 发送。超过五分钟的时间戳拒绝。

事件必须含 `sandbox: true`、`eventId`、`invoiceId`、`amountFen`、`currency: "CNY"`。类型为 `invoice.recorded`，或含 `refundId` 的 `refund.recorded`。重复事件返回原接收结果类别，同事件 ID 改内容和超额退款返回 409。账单、退款及幂等记录使用同一个数据库事务。

回执表示隔离账本收件。账本和正式支付、工作室授权及订阅切换完全独立。实际支付机构验签、收费和退款需独立授权与联调。
