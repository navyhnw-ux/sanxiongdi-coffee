# V1.2 商业运营候选

基线为 PR #40 的 0990944，已包含 #37–#41。main 仍为 ba65771。本分支仅用于隔离验收。

## 微信网关

旧 QA 配置仅覆盖 codex/release-sprint。V1.2 在 Vercel Preview 单独设置 MP_CLOUD_GATEWAY_URL、MP_QA_ENTRY_KEY 和 MP_QA_PUBLIC_READ_KEY。入口与服务端凭据分别随机生成，均为 32 字节。Staging 的 mp-gateway-v12 复用原网关处理函数，部署时将 STAGING_KEY_SHA256 替换为服务端凭据十六进制文本的 SHA-256 摘要（不含换行）。未替换则拒绝所有访问。仅允许 Staging 的 qa- 店铺。原 Edge 和旧分支均不修改。回滚时先移除 V1.2 部署的访问，再撤销该函数和三项分支配置。

Staging Edge v1 实测未授权目录 403，授权目录 200、无会话 me 401。店铺关闭，目录为空。网关与域测试 72 项、小程序 28 项通过。体验测试用受控请求头 X-MP-QA-Entry-Key，禁止把凭据打包到客户端。

目录、扫码参数和详情页只认原七款。详情图以经人工审核无价格的 HTTPS 目录 TARO_APP_DETAIL_ROOT 加商品 ID 加 01.webp 至 06.webp 接入。未配置时沿用示意图。原始 42 张图片待核实，售价取服务端。微信支付关闭。
