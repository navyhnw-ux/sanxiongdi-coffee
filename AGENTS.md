<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Three Brothers Coffee OS

- 使用与 CI 一致的 Node.js 22。根目录与 apps/miniprogram 各有独立的 npm 锁文件，分别执行 npm ci。
- 根目录运行 npm run dev，Web 工作台使用 3847 端口，iPad 从 /tablet 进入。小程序从 apps/miniprogram 以 Staging HTTPS API 地址设置 TARO_APP_API_BASE 后执行 npm run build:weapp，在微信开发者工具导入其 dist 目录。本机联调使用 H5，API 地址可设为 http://127.0.0.1:3847。
- 只将 threebro-coffee-staging（dcxnzyylpzjnalqdpwpt）的 URL 和可发布密钥放进被 Git 忽略的 .env.local。小程序的 TARO_APP_API_BASE 指向本地或 Staging BFF，禁止在客户端配置服务端密钥。
- 改动前检查工作区和上游分支。通过独立分支和 PR 开发，保留 Web 工作台。生产数据库、旧官网 tbcoffee、正式域名及 main 合并需单独授权。
- 已应用的迁移保留其版本名。运行 npm run check:migrations，应用迁移前单独核对目标项目及远程迁移历史。
- 提交前运行相关 lint、typecheck、test 及构建。用 Staging 测试账号验证 iPad 业务和小程序云端流程。

## 经营数据安全

涉及工作室身份、权限、迁移、缓存或导出时，遵循 [多租户权限](/docs/architecture/multi-tenant-security.md)。使用已验证身份和实时成员关系检查 `studio_id`，在隔离环境验证数据库约束及跨工作室拒绝路径。
