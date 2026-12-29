# 三兄弟咖啡轻量 OS · UI 验收

[PR #47](https://github.com/navyhnw-ux/sanxiongdi-coffee/pull/47) · [源码 4ac02f3](https://github.com/navyhnw-ux/sanxiongdi-coffee/tree/4ac02f3/apps/miniprogram) · [GitHub Actions](https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/52553411405)

- Taro 构建按仓库 CI 配置使用 https://api-preview.invalid。仅供页面和失败保护检查，未连接正式系统。请勿输入真实账号或支付资料。
- [微信开发者工具编译验收包](WeChat-compile-only.zip) 含 dist 目录，使用 touristappid，17 个页面。仅 Taro 编译完成，不得上传。未进行微信真机、平台审核、真实交易或正式发布。
- [员工视图与商城设计说明](../../apps/miniprogram/docs/HALLMARK.md)。Hallmark 固定在 v2.0.0；按 App Screen 审计，未复制模板。静态检查 14 个 FAIL 均为规则 48，检查器未识别同时适配微信 page 和 H5 的令牌根声明；保留其余 20 条间距复核及 4 项提示。详见 mp-design-check.log，未标记全通过。
- TypeScript 通过，领域测试 33 项、发布保护 5 项通过。H5 截图为 Chromium，消费者端验证无服务时的状态，mock 前缀和员工录屏只用浏览器本地拦截、空台账和虚构邮箱，不构成真实认证、库存或 Staging 验证。无客户卡片、有效令牌和生产写入。
- 尚缺可登录的隔离员工账号和 Staging API。核对 Web 与小程序账号及工作室，测试两个工作室切换、采购入库、跨端读取、未授权角色拒绝、同一幂等键重放、验证码及邀请回跳后，再由微信开发者工具在 360/390/430 设备验证输入法、安全区和断网恢复。
