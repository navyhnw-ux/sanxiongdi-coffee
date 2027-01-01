# 商用 A 线 · 第一批 H5 验收

9542d4c 的 Chromium H5 检查。对照图 before-390 来自工作区保留的 4ac02f3 H5 包。home 为当前首页，blind 为点击盲盒后的目录，offline-390 为实际浏览器录屏。全部 API 由测试浏览器刻意阻断，验证网络异常提示、包装示意和未开售状态。360、390、430 三档页面宽度均与视口一致，入口没有历史档案数，点击后正确筛选 1 支未开售盲盒。

复现时使用本地 H5 构建并启动静态服务，提供 Playwright、Chromium 和 FFmpeg，在小程序根目录执行 node scripts/check-catalog-entry.cjs 输出目录 本地端口。

微信 Taro 使用 https://staging.invalid 仅作编译，禁止上传。H5 构建通过，入口 338 KiB 超过 244 KiB 推荐值。员工库存队列已验证领域逻辑，未进行真实账号和真机复核。没有接通 Staging、销售结算或支付。
