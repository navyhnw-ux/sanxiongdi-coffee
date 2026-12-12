# 三兄弟咖啡 · 微信小程序消费者端预览

这是消费者端的验收候选。包含首页、商城、商品详情、购物袋、地址、预订单、订单、物流、个人中心和扫码追溯。云端验收包与正式上架分别审核。

2026-12-02 的界面是在已定方向（暖米白、森林绿、咖啡棕，精品咖啡、移动端优先）里的一次视觉刷新，不是 ChatGPT 正式设计稿的签字。

销售目录允许《产品售价清单》中有明确库存映射、已上架的规格。未定价的 10 支豆款仅展示。开发模式使用与 Web 和 iPad 共用的本地工作室 SQLite 账本。已托管的工作室由 HTTPS BFF 转发到配置的云网关，缺少网关时目录和订单会返回服务不可用。

小程序只调用本仓库的 `/api/mp/v1`。它不连接 Supabase，客户端也不保存 AppSecret。生产构建必须显式提供 `TARO_APP_API_BASE`，不能再把 `127.0.0.1` 编进发布包；微信小程序构建必须使用 HTTPS API 域名。H5 本地预览可以显式使用 localhost。 `project.config.json` 里的 `touristappid` 是微信开发者工具的游客占位，不是三兄弟的 AppID。

## 豆款、库存和追溯契约

官网保留 V3 slug。图片以相同 slug 的 packaging / beans / cupping 三件套打包，豆单通过下表的稳定 productId 与目录合并，改展示名称不会改变绑定。盲盒 `blind_box` 为小程序专属。

| 官网 slug | 小程序 productId |
| --- | --- |
| sidamo | ethiopia_sidama |
| yirgacheffe | ethiopia_yirgacheffe |
| nyeri | kenya_nyeri |
| nyamasheke | rwanda_nyamasheke |
| huila | colombia_huila |
| antigua | guatemala_antigua |
| tarrazu | costarica_tarrazu |
| cerrado | brazil_cerrado |
| sumatra | indonesia_sumatra |
| baoshan | china_baoshan |
| rock-blend-1 | rock_blend_1 |
| rock-blend-2 | rock_blend_2 |
| spark-blend | spark_blend |
| northfield-blend | kitano_blend |
| morning-blend | morning_blend |
| deep-lane-blend | deep_alley_blend |

`GET /api/mp/v1/catalog/products` 的 `availability` 汇总该商品的可售规格。详情返回每个 SKU 的状态，购物袋只接受有正数服务端报价且明确有库存的 SKU，结算与建单仍由服务端按实际数量复查。店铺明确绑定 `mpSkuId → internalProductId + internalSkuId`，仅把已放行且未预留完的成品库存计入待售。订单保留真实分配的批次及履约记录。消费者以包装上的公开短码查询已发布档案。

- `pages/trace/index` 已提供相机扫码、手动输入追溯码和履历展示界面，可从首页 Bean Journey 区域进入，也可由小程序码携带 `scene` 参数进入。
- 页面请求 `GET /api/mp/v1/trace/:code`。接口只从配置的云网关读取已发布档案，并筛选消费者可见字段。网关尚未配置时，页面会显示服务暂不可用。
- Web 和 iPad 的包装页面可点击成品批次查看内部生产记录。公开档案需要网关侧正式签发、发布及限流，包装标签仍待接入。

## 临时默认

- 测试订单进入「待商家确认」，支付状态是 `offline_pending`。微信支付尚未联调。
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

### V3 店铺扫码

- 店铺码落地 `pages/home/index?storefront=<公开店铺 ID>`。微信带参码的 scene 可使用 `store:<公开店铺 ID>`，须符合微信场景值长度限制。消费者会话、购物袋和未确认结算按店铺分开，老入口继续走部署默认店铺。切换不会自动重提原店铺的订单。
- 云端默认店铺由 `MP_WECHAT_STOREFRONT_ID` 配置。额外公开店铺要逐一加入云端 Edge 的 `MP_PUBLIC_STOREFRONT_IDS`（逗号分隔），并与对应启用工作室和同一微信 AppID 绑定。额外列表不开放 `qa-` 店铺。携带未知或重复店铺参数的请求返回未找到。
- 网关里的店铺参数用于选择已公开店铺。订单与库存仍由消费者会话的工作室、店铺和账号绑定决定。沙箱和正式支付尚未激活。
- V3 包装标签是 `v3.<公开店铺 ID>.<短追溯码>`，也支持可扫码的带 `storefront` 和 `code` 的 HTTPS 链接。已有裸短码继续按当前或默认店铺查找。先发布迁移再发布网关，确保两参数追溯 RPC 已生效。
