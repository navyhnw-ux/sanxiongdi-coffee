# 微信员工登录和绑定

商城继续使用独立消费者会话。员工绑定不需要商城账号、店铺或库存，不合并订单和工作室，不根据邮箱创建成员。Web、iPad 和小程序共用 Supabase Auth 的已验证用户。平台角色、会员额度及每次选取工作室时的实时成员检查均不变。

## 员工使用

1. 在「我的 → 员工工作台」用现有 OS 邮箱密码或邮箱验证码登录。新用户先注册、验证邮箱。使用邀请时应与受邀邮箱相同。
2. 登录后十分钟内在「选择工作室 → 管理微信与邮箱绑定」确认当前邮箱，选择绑定。已有绑定不得被其他账号覆盖。换微信时先用邮箱登录并在此解除原绑定。
3. 此后可选「微信登录 · 验证绑定邮箱」。微信换码确定绑定对象，邮件中的六位验证码证明邮箱归属。每步使用新的 wx.login code，验证码和链接只选其一。员工令牌仅存在内存中。解绑不等于撤销全部历史会话，丢失设备时还需通过账号安全流程撤销会话。

## 兼容接口

- POST /api/mp/staff/v1/auth 增加 loginOtp。已有注册、验证、刷新、退出、密码登录及忘记密码操作保持原有语义。仅显式注册可新建账号。
- POST /api/mp/staff/v1/auth/wechat 仅接受 JSON。status、bind、unbind 需要员工 Bearer。bind 另需 code。send 需要 code。verify 需要新 code 与 otp。send 不返回邮箱，verify 成功返回现有 StaffSession。微信识别不代替邮箱验证。WX_NOT_BOUND 走邮箱登录，LINK_CONFLICT 不覆盖，REAUTH_REQUIRED 重新登录，429 等待，503 使用原邮箱入口。禁止记录请求正文、Auth 头和微信换码 URL。
- GET /api/mp/staff/v1?resource=green&summary=1&studioId=… 返回原有 context、items 及可空 bulkGrams。旧端仍可单独访问 context 和 roasted。未知汇总不得显示零。工作室列表和申请并行加载。登录请求与刷新只按同一身份上下文合并，不缓存角色。

## 发布与回退

在隔离环境核对迁移清单及完整备份后，按序应用 20270101120000_staff_wechat_identity.sql。先验证已存在的限流 RPC 和 auth.sessions，再部署 mp-gateway。检查环境对应的 Supabase URL 和 MP_CLOUD_GATEWAY_URL。测试入口保留既有 QA 代理，绝不将密钥打入小程序。Edge 侧独立配置 WECHAT_APPID、WECHAT_APPSECRET、既有 Supabase 机密和公开密钥组。按环境设置 SiteURL、允许回跳路径、六位 OTP 和邮件限流，核对 signup-confirmation、magic-link、recovery 三份模板。未实际同步前不要依赖新邮件内容。

先设置 Edge MP_STAFF_WECHAT_ENABLED=1，再以 TARO_APP_STAFF_WECHAT=1 构建隔离微信包。默认均关闭。仅用获准的测试邮箱及真机检查绑定、错误微信、错误收件人、验证码重放、禁用、撤销、不同工作室切换和断网重试。不得把 H5 或模拟接口作为微信实测。

异常时关闭 Edge 开关并恢复旧应用、模板和网关。保留绑定数据，不删除用户。若需暂停 RPC，管理员撤销 service_role 对该函数的 EXECUTE，待核对后恢复。scripts/check-staff-wechat.sql 只在空白本地 PG 运行，使用最小 Auth 夹具并回滚，禁止在托管环境直接运行。
