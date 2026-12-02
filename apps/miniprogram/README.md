# 三兄弟咖啡 · 微信小程序消费者端预览

这是 P3 消费者端的技术预览，不是正式上架包。目录商品都标成「演示数据」，不是在售库存。

2026-12-02 的界面是在已定方向（暖米白、森林绿、咖啡棕，精品咖啡、移动端优先）里的一次视觉刷新，不是 ChatGPT 正式设计稿的签字。

销售目录只用《产品售价清单》的 6 支豆子和 18g×4 随机风味盲盒。预烘焙订单和豆单开关写在本机 `.data/mp-sales-preview.json`，不写托管库。

小程序只调用本仓库的 `/api/mp/v1`。它不连接 Supabase，客户端也不保存 AppSecret。`project.config.json` 里的 `touristappid` 是微信开发者工具的游客占位，不是三兄弟的 AppID。

## 临时默认

- 下单后状态是「待商家确认」，没有微信支付。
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

浏览器打开终端里打印的本地地址（默认 `http://127.0.0.1:10086`）。

只要构建、不要热更新：

```bash
TARO_APP_API_BASE=http://127.0.0.1:3847 npm run build:h5
```

产物在 `dist/`。用任意静态服务器打开 `dist/index.html`。路由是 hash 模式。

## 微信开发者工具

```bash
npm run build:weapp
```

用微信开发者工具打开本目录。在拿到真实 AppID 之前保持 `touristappid`，并关闭 URL 校验做本地预览。不要把 AppSecret 写进这个目录。

## 还需要用户提供

真实 AppID / AppSecret、ICP 备案域名、食品类目资质，以及由人录入的真实商品、价格和图片。草稿表结构在 `supabase/drafts/`，不要对托管库执行。
