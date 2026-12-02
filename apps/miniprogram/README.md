# 三兄弟咖啡 · 微信小程序消费者端预览

这是 P3 消费者端的技术预览，不是正式上架包。目录商品都标成「演示数据」，不是在售库存。当前已包含首页、商城、商品详情、购物袋、地址、预订单、订单、物流、个人中心和扫码追溯入口。

2026-12-02 的界面是在已定方向（暖米白、森林绿、咖啡棕，精品咖啡、移动端优先）里的一次视觉刷新，不是 ChatGPT 正式设计稿的签字。

销售目录只用《产品售价清单》的 6 支豆子和 18g×4 随机风味盲盒。预烘焙订单和豆单开关写在本机 `.data/mp-sales-preview.json`，不写托管库。这份文件只适合本机开发：部署到 Vercel 后，serverless 磁盘是临时的，多个实例也不共享，订单和豆单开关不会可靠保留。

小程序只调用本仓库的 `/api/mp/v1`。它不连接 Supabase，客户端也不保存 AppSecret。生产构建必须显式提供 `TARO_APP_API_BASE`，不能再把 `127.0.0.1` 编进发布包；微信小程序构建必须使用 HTTPS API 域名。H5 本地预览可以显式使用 localhost。 `project.config.json` 里的 `touristappid` 是微信开发者工具的游客占位，不是三兄弟的 AppID。

## 当前追溯入口状态

- `pages/trace/index` 已提供相机扫码、手动输入追溯码和履历展示界面，可从首页 Bean Journey 区域进入，也可由小程序码携带 `scene` 参数进入。
- 页面请求 `GET /api/mp/v1/trace/:code`。该消费者匿名接口目前尚未实现，追溯码签发/撤销/发布数据库表也尚未落地；因此目前只能完成界面与扫码入口，不能展示真实咖啡履历。
- 在匿名 API、追溯码哈希存储、审核发布、限流、防枚举和字段 allowlist 完成前，不要生成正式包装二维码或将此页面作为已上线追溯功能宣传。

## 临时默认

- 下单后状态是「待商家确认」，没有微信支付；当前预览订单存储在本机文件，不适合 Vercel 多实例正式营业。
- 游客可看首页、商城、详情；购物车结算和订单需要登录。
- 购物车存在本机。
- H5 使用「预览登录」。生产环境默认关闭，除非显式设置 `MP_PREVIEW_AUTH=1`。
- 微信 `wx.login` 会把 code 交给 `POST /api/mp/v1/auth/wx-login`。没有 `WECHAT_APPID` / `WECHAT_APPSECRET` 时接口直接失败，不会编造 AppID。

## 运行 H5

在仓库根目录另开一个终端启动 BFF：

```bash
npm run dev
```

再在本目录：

```bash
npm ci
TARO_APP_API_BASE=http://127.0.0.1:3847 npm run dev:h5
```

浏览器打开终端里打印的本地地址（默认 `http://127.0.0.1:10086`）。生产模式 H5 静态构建如需本地联调，也可显式使用 localhost：

```bash
TARO_APP_API_BASE=http://127.0.0.1:3847 npm run build:h5
```

产物在 `dist/`。用任意静态服务器打开 `dist/index.html`。路由是 hash 模式。

## 微信开发者工具

小程序单独打包，不进 Vercel。打包前必须设置已经部署且加入微信 request 合法域名的 HTTPS API 地址：

```bash
TARO_APP_API_BASE=https://你的已备案API域名 npm run build:weapp
```

打包、导入 `dist`，以及上传时填写的后端域名，见 [docs/miniprogram-wechat.md](../../docs/miniprogram-wechat.md)。不要把 AppSecret 写进这个目录。

## 还需要用户提供

真实 AppID / AppSecret、ICP 备案域名、食品类目资质，以及由人录入的真实商品、价格和图片。草稿表结构在 `supabase/drafts/`，不要对托管库执行。
