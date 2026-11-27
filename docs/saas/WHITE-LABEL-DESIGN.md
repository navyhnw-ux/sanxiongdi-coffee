# 多端产品与白标设计（Bot 3）

- 日期：2026-11-24（北京时间）。只读设计。
- 已定：SD-02（基础版「三兄弟咖啡 OS」、高级版白标）、SD-15（配置化，不分代码分支）、SD-06（现有 Web 不擅自重构）。
- iPad 与小程序的页面、接口、问题沿用 P0 统一文档：`/workspace/threebro/p0-ipad-miniprogram/docs/architecture/ipad-miniprogram-architecture.md`、`*-api-contract.md v0.2`、`submission/chatgpt-submission.md`（D-01~D-60）。本文只写 SaaS 带来的增量。

## 1. 现状（代码实查）

| 项 | 现状 | 证据 |
|---|---|---|
| 品牌文字 | 「三兄弟咖啡」硬编码在 6 个文件：`src/app/layout.tsx`（title / applicationName / appleWebApp）、`src/components/layout/app-shell.tsx`（2 处）、`src/app/login/page.tsx`、`src/app/welcome/page.tsx`、`src/app/invite/accept/page.tsx`、`src/data/studio-demo.ts` | `rg "三兄弟" src` |
| 主题 | 颜色已是 CSS 变量（`--primary`、`--brand-ink`、`--brand-brown` 等，`src/app/globals.css:132-140`）；图表经 `readCssVar` 读取（`src/lib/css-var.ts`） | 代码 |
| Logo / 图标 | 无（`public/` 只有模板 svg） | P0 前端审计 |
| 域名 | 单一部署（beta：Vercel `sanxiongdi-coffee-beta`），中间件不识别 Host | `src/middleware.ts` |
| 多端 | 只有 Web；iPad、小程序、平台控制台都不存在 | P0 审计 |

结论：主题变量化已经有基础，白标主要缺的是「品牌数据从哪里来」和「按 Host/会话选租户品牌」。

## 2. 白标原则

1. **一套代码、一套部署**（平台控制台可独立部署，因为它是另一种权限体系，不是另一个品牌版本）。
2. 品牌 = `tenant_branding` 一行数据 + `entitlements` 决定哪些字段生效。
3. 只开放有限令牌（P-24）：产品名、Logo、favicon、主色/强调色（从调色板约束里选，自动计算前景色与对比度）、登录页背景图、联系方式、是否显示「Powered by 三兄弟咖啡 OS」。不开放任意 CSS/HTML/JS。
4. 业务功能、页面结构、文案逻辑对所有租户一致；白标只换皮，不换流程。

## 3. 品牌解析顺序

```
请求进入
 ├─ Host 是自定义域名且 tenant_domains.verified → 该租户品牌（登录前即可显示）
 ├─ Host 是 {slug}.平台域名 → 该租户品牌
 ├─ 已登录 → active tenant 的品牌（受 entitlements 约束）
 └─ 其他 → 基础品牌「三兄弟咖啡 OS」
```

- 基础版租户即使配置了品牌数据，`entitlements.white_label=false` 时也只显示基础品牌（数据保留，升级即生效）。
- 品牌数据通过服务端注入根布局 CSS 变量与 `<title>`；**改造点是根布局与 AppShell 的品牌文字来源**——这属于改现有 Web 文件，需要明确批准（与 P0 的 D-02 同类问题）。若不批准，白标只能先在 iPad / 新页面上生效。

## 4. 基础版与高级版差异

| 能力 | 基础版 | 高级版 | 实现 |
|---|---|---|---|
| 系统名称 / Logo | 三兄弟咖啡 OS | 客户自有 | `tenant_branding` + `entitlement white_label` |
| 访问域名 | `{slug}.平台域名`（或统一域名 + 登录选租户，P-23 待审） | 支持自定义域名 | `tenant_domains` + 域名验证 + Vercel 域名绑定 |
| 主题色 | 统一 | 有限令牌 | CSS 变量 |
| 登录页 | 统一 | 背景图、欢迎语 | 同上 |
| Powered by | 显示 | 可配置 | `show_powered_by` |
| 小程序品牌 | 统一品牌 | **需单独评估**（见 §6） | — |
| 业务数据隔离 | 支持 | 支持 | 同一套 RLS |
| API | 统一 API | 统一 API；高级 API 集成另作授权项 | `entitlements` |

## 5. 各终端在多租户下的增量

| 终端 | 增量 | 依赖 |
|---|---|---|
| Web（现有） | 顶栏显示租户名（已有，取 `studios.name`）→ 改取 tenant；加「切换租户」（P-04，需批准改顶栏）；页面与流程不变 | P-04 |
| iPad `/tablet` | 登录后选择租户 + 模式（D-07）；设备不绑定租户，账号绑定；PWA manifest 名称与图标按租户品牌动态生成（D-33 增量） | P0 D-02、D-33 |
| 小程序消费者 / B2B | 网关先解析租户（三兄弟自用：固定一个 tenant；多租户：按 AppID 或渠道码映射，需单独评估），再走 `/api/mp/v1` | D-34、P-20 |
| 平台控制台 | 新建，独立部署；租户列表、状态、套餐、用量、域名验证、支持授权申请；**没有业务数据页面** | P-13 |

## 6. 微信小程序白标：需单独评估

以下事项本轮**只标注「需单独评估」，不给方案**：

- 每个白标客户是否需要自己的小程序主体、AppID、认证、备案与类目资质（与 D-59 同类，但主体是客户）。
- 第三方平台代开发/代运营模式是否适用、审核如何进行。
- 一套小程序代码按租户参数化构建的可行性与审核风险（与 D-58 相关）。
- 合法域名、业务域名、支付商户（未来）在多租户下的配置。
- 个人信息与数据驻留（P-30）。

在评估结论出来前：高级版只承诺 Web/iPad 白标；小程序阶段只服务三兄弟自用（单租户），网关设计保留 `tenant_id` 解析层，避免返工。

## 7. 防止白标变成多套代码

- 禁止按租户 `if (tenant === 'xxx')` 分支；CI 检查代码中不出现租户 id/slug 字面量。
- 品牌令牌有 JSON Schema 校验；新增令牌要走 ADR。
- 截图回归：基础品牌 + 1 个测试白标品牌，每次发布都比对（设计但未运行）。
