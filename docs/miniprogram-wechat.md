# 微信小程序单独打包

`apps/miniprogram` 和网页、iPad 在同一个仓库，但是独立的 Taro 小程序。它不是 Next.js 页面，也不进 Vercel 部署物。

网页和 iPad 仍由仓库根目录的 `npm run build` 部署。小程序只请求这个站点上的 `/api/mp/v1`。商家改豆单、推进进度的页面是 `/commerce/preorders` 和 `/tablet/preorders`，随网页一起部署。

`.vercelignore` 排除了整个 `apps/miniprogram`。根目录构建不会执行 Taro，也不会把 `dist` 放进 Next 的页面或 `public`。

## 打包

在 `apps/miniprogram` 目录：

```bash
npm ci
TARO_APP_API_BASE=https://<网页后端域名> npm run build:weapp
```

`<网页后端域名>` 是已经部署、并且能打开 `/api/mp/v1` 的那个 HTTPS 主机。不要末尾斜杠，不要加上 `/api`。仓库里不记录具体域名，也不填写 AppID。

`TARO_APP_API_BASE` 会编译进小程序。上传包如果仍用默认的 `http://127.0.0.1:3847`，真机不会打到测试站。本机模拟器才用这个地址，并且只在开发者工具里关闭 URL 校验时可用。

产物在 `apps/miniprogram/dist`，已忽略，不要提交。`build:weapp` 会在 dist 里写 `project.config.json`，`miniprogramRoot` 指向当前目录。

`npm run build:h5` 只给本机浏览器看，不上传微信，也不部署到 Vercel。

## 用微信开发者工具打开

打包完成后，导入 `apps/miniprogram/dist`。

仓库里的 `project.config.json` 使用 `touristappid`，这是游客占位，不是三兄弟的小程序 AppID。上传前在开发者工具的项目设置里改成微信公众平台里该小程序的 AppID。不要把 AppID 或 AppSecret 写回仓库。AppSecret 只放在服务端环境，这一增量不设置。

## 上传时填的后端域名

微信公众平台 → 开发管理 → 开发设置 → 服务器域名：

- request 合法域名：填网页后端的 HTTPS 域名，带 `https://`，不带路径，不带端口。小程序实际请求是 `https://<该域名>/api/mp/v1/...`。
- 这一版没有上传文件，也没有 websocket，uploadFile、downloadFile、socket 合法域名可以先空着。
- 这一版不在小程序里打开网页，业务域名可以先空着。

域名需要已经完成 ICP 备案，否则平台不让保存。保存域名和上传代码都在微信侧完成，不在这个仓库里执行。

预烘焙订单目前写在服务器本机的 `.data/mp-sales-preview.json`。Vercel 没有持久磁盘，测试站上的订单不会可靠留下来。这一增量没有改成托管库。
