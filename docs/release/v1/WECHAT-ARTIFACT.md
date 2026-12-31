# 微信体验包验收

在小程序目录使用既有 build:weapp:release 构建。回仓库根目录，保留同一组 MP_RELEASE_CHANNEL、MP_APPROVED_APPID、MP_APPROVED_API_ORIGIN、TARO_APP_API_BASE 环境变量，执行 `node scripts/check-wechat-artifact.mjs`。只读检查 dist-release 的 AppID、主包完整性、域名校验开关、公共模块 API 来源、私有覆盖与调试文件。不能替代真机及平台审核。普通 touristappid 编译包被拒绝。

待运营人员在微信公众平台逐项核实并保存脱敏凭据。

- 核对主体、小程序 AppID、类目、服务范围、备案状态及管理员体验权限。
- 核对 request 合法域名与独立测试 HTTPS 来源、证书链、有效期及域名备案。按实际使用核实上传、下载、WebSocket 域名，不能关闭域名校验。
- 对照实际采集的地址、电话、微信身份、相机扫码及隐私接口，核对隐私声明、授权提示、拒绝路径及数据删除联系渠道。
- 实机复核登录、角色、弱网恢复、缺货拒单、重放、取消及跨工作室隔离。支付保持关闭。记录设备、微信版本、测试包摘要、测试批次与回滚入口。
- 体验版上传与正式审核分别确认。未完成平台核对时不得将本地检查结果当作发布许可。
