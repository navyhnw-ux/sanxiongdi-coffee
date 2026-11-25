# Staging 环境变量核对

## 结论与证据范围

- [已执行·本轮只读] 从 GitHub main `b5e2ad1…` 取得 `.env.example`、`src/lib/supabase/env.ts`、`client.ts`、`server.ts`，原始工具返回在 `evidence/current/*-raw.txt`。
- [静态审查] 下列是**变量名称与代码引用清单**，不是已经部署/保存生效的 Staging 配置。
- [未取得] 没有 Staging Next.js 部署环境变量导出/控制台证据；本轮不访问 Vercel，也不读进程环境值。不能据此证明任何已部署 Next.js 正连接 Staging。
- [已执行·历史M0] 合成账号冒烟脚本用固定 Staging URL 与仓库外私有文件中的 publishable key/密码调用 Auth；这不等于建立了 Next.js Staging 运行环境。

## 变量名与前后端引用

| 变量名 | `.env.example` | 静态使用范围 | 本轮展示值 / 当前生效证据 |
|---|---|---|---|
| NEXT_PUBLIC_SUPABASE_URL | 有 | env.ts 读取；client.ts 的 createBrowserClient 与 server.ts 的 createServerClient 共用 | 样例 `https://YOUR_PROJECT_REF.supabase.co`；部署实际值未取得 |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | 有 | 同上，优先此值 | `[REDACTED / 不读取实际值]`；样例只占位 |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | 注释中有 | 同上，仅兼容旧名作为回退 | `[REDACTED / 不读取实际值]` |
| SUPABASE_SERVICE_ROLE_KEY | 无配置样例 | env.ts 作为禁止值检查；server.ts 调用检查函数 | 禁止配置；实际环境是否存在未读取/未证明 |
| NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY | 无配置样例 | env.ts 同上；不得进入客户端 | 禁止配置；实际环境是否存在未读取/未证明 |
| SQLITE_PATH | 注释中有 | 本地 SQLite 可选路径；不属于 Supabase Staging 连接参数 | 样例 `.data/sprint1.sqlite`；实际未读取 |
| AI_BASE_URL | 注释中有 | AI/OCR 样例配置；本次只盘点名称，不调查实现 | 样例公共网关域名，不代表 Staging 生效 |
| AI_API_KEY | 注释中有 | 非 NEXT_PUBLIC 名称；不能因名字就证明未暴露 | `[REDACTED / 不读取实际值]` |
| AI_VISION_MODEL | 注释中有 | 样例，非本次 Supabase 环境必要项 | 实际未读取 |
| AI_OCR_ALLOW_DEMO | 注释中有 | 样例，非本次 Supabase 环境必要项 | 实际未读取 |

没有代码要求单独的 `STAGING_PROJECT_REF` 变量；项目由 URL 中的 ref 绑定。[静态审查] NEXT_PUBLIC 前缀可进入客户端打包；服务器也在读同一组公开 URL/可发布密钥。`assertNoServiceRoleInEnv()` 的存在不证明部署时执行过，也不证明真实环境未误设。

## URL / Ref 对照（项目标识非密钥；正文URL脱敏）

| 环境 | Project Ref（用户要求的项目ID） | 脱敏 API URL | Auth / Storage 对应 |
|---|---|---|---|
| Staging | dcxnzyylpzjnalqdpwpt | `https://dcxn…pwpt.supabase.co` | 同一域名加 `/auth/v1`、`/storage/v1` |
| Production（历史记录，本轮未连接） | ehtorkecueqatwympgsy | `https://ehto…pgsy.supabase.co` | 不用于本轮任何请求 |

[已执行·本轮只读] 当前 get_project 返回 Staging ref 与其主机前缀一致。原始项目元数据/历史登录日志含完整公开主机名，但不含任何连接串口令/API密钥；正文采用脱敏URL，完整ID用于避免误操作。

## 是否存在 Production URL 或错误连接

- [静态审查] 所查 GitHub 样例与三个 Supabase 连接文件没有硬编码生产 ref；样例 URL 是占位符。**未进行全仓库/部署环境扫描，不能说全系统绝无生产 URL**。历史部署/生产文档出现生产 ref 本身不是错连证据。
- [已执行·历史M0] `apply.log` 与 `login_test.log` 指向 Staging；本地恢复目标为独立 Unix socket/端口，不是生产。
- [未取得] Staging 部署环境的真实变量名/保存状态/URL 归属核验，因此“运行时环境变量完全隔离”仍待人工补证。当前没有发现错误连接证据，不等于已经证明没有错连。
