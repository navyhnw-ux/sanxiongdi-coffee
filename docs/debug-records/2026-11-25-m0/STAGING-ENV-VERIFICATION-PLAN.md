# Next.js Staging 环境变量核验方案

**状态：尚未执行。** 本文不读取、不输出任何密钥，不拉取 `.env`，不配置部署，不访问 Production。已部署的 Staging Web 是否存在，现有证据是 **未取得**。

依据只来自已归档的静态材料：`ENVIRONMENT.md`、`evidence/current/env.example-raw.txt`、`supabase-env.ts-raw.txt`、`supabase-client.ts-raw.txt`、`supabase-server.ts-raw.txt`、`local-env-filenames-only.json`。样例里的占位符不是部署值。

## 1. 要核的名称

| 变量名 | 代码里的用法 | 核验时只记录 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `getSupabaseUrl()`；浏览器 `client.ts` 与 SSR `server.ts` 共用 | 名称是否存在；值不抄录。只允许私下抽出主机名中的 project ref，与 Staging ref 比较后记录「一致 / 不一致」 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `getSupabasePublishableKey()` 优先使用；可进入客户端包 | 是否存在。不记录值 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 仅当上一名称没有值时回退 | 是否存在。不记录值 |
| `SUPABASE_SERVICE_ROLE_KEY` | `assertNoServiceRoleInEnv()` 视为禁止 | 只记录是否存在。存在即停止 |
| `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY` | 同上，且名称带 `NEXT_PUBLIC` | 只记录是否存在。存在即停止 |
| `SQLITE_PATH` | 本地 SQLite 样例，不是云 Staging 连接参数 | 不作为 Staging 通过条件 |
| `AI_BASE_URL` / `AI_API_KEY` / `AI_VISION_MODEL` / `AI_OCR_ALLOW_DEMO` | 袋标 OCR 样例 | 本次连接核验不读值、不判断 |

没有单独的 `STAGING_PROJECT_REF` 变量。项目归属只能由 URL 主机中的 ref 判断。Staging ref 为 `dcxnzyylpzjnalqdpwpt`。生产 ref `ehtorkecueqatwympgsy` 只作停止对照，这次不连接生产，也不读取生产环境配置。

## 2. 将来可以怎么核（现在不做）

1. **名称与是否存在。** 在部署控制台查看变量名列表，或使用只列出名称的命令。禁止 `env pull`、禁止打开解密值、禁止把值写入日志、工单或本仓库。记录表只有：名称、存在或不存在。
2. **URL 是否属于 Staging。** 由被授权的人在不留存全文的前提下查看 `NEXT_PUBLIC_SUPABASE_URL`，只取出主机最左边的 project ref，与 `dcxnzyylpzjnalqdpwpt` 比较。记录结果三个字之一：一致、不一致、未取得。不记录完整 URL，不记录任何 key。
3. **运行时。** 仅当前两步都通过后，另一次授权可以打开 Staging 站点，只看浏览器请求的主机名是否为该 Staging 主机。不保存 Authorization 头，不保存 cookie，不保存 key。这一步同样尚未执行。
4. **仓库静态边界已经做过的部分。** 2026-11-25 只读复核看过样例和三个连接文件，没有硬编码生产 ref；本地文件名清单只有 `.env.example`，且写明没有读值。这不能证明某个已部署环境。

## 3. 停止条件

出现任一条即停止，不继续看下一个环境，也不要「顺便」打开生产：

- 工具或页面将要显示、复制或提交密钥、JWT、数据库口令
- 将要执行 `env pull` 或把环境导出到仓库
- URL 的 ref 等于生产 ref `ehtorkecueqatwympgsy`
- URL 的 ref 不是 `dcxnzyylpzjnalqdpwpt`，或 URL 不存在
- 任一 service_role 变量名存在
- 核验步骤需要连接生产项目或读取生产环境配置

停止之后的结论写作「未取得」或「发现错误连接风险后已停止」，不能写成环境已隔离。

## 4. 现在的判定

已部署 Staging 是否存在：**未取得**。运行时变量隔离仍是 M0 矩阵中的 **BLOCKED**。本方案没有把缺口标成通过。
