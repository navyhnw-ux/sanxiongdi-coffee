> 本文件是 2026-11-30 资料包的盘点记录。拟上传的文件已按清单写入本 PR；「尚未 push / 开 PR」等准备阶段措辞以 `DEV-SUMMARY.md` 第 6 节为准。

# 未纳入本包上传集的材料及原因

整理时间：2026-11-30 Asia/Shanghai。下列路径均在本机工作区盘点过，**不进入 `copies/`，也不建议上传到 GitHub。**

## 1. 密钥、凭据、环境与数据库转储

| 路径或类别 | 原因 |
|------------|------|
| 任何 `.env`、连接串、密码、token、vault 中的密钥、API key | 禁止入库 |
| `/workspace/threebro/m0/private/`、`/workspace/threebro/h1/private/` | 私有目录 |
| `/workspace/threebro/m0/backup/`、`export_prod/`、`pgdata-restore/`、`m0-restore-20261128/` | 备份 / 恢复目录 / 可能含数据或凭据 |
| `/workspace/threebro/m0/sql/`、`h1/sql/`、各类 dump、`*.sql` 数据、`prod_reconstructed_*.sql`（若含策略/函数全文且非仓库已跟踪迁移） | 库数据或从环境导出的 SQL |
| `/workspace/threebro/m0/advisors_prod.txt`、`advisors_staging.txt` | Advisor 原始输出，可能含环境细节 |
| `/workspace/threebro/m0/prod_auth_rls_linehash.txt`、`prod_mig_meta.json`、`prod_mig_meta_raw.txt`、`prod_migrations_raw.txt`、`raw_prod_policies.txt` | 生产元数据 / 策略原文导出 |
| `/workspace/threebro/m0/restore-drill/` 中的计数与数据核对文件 | 恢复演练数据痕迹；其中个别 markdown 已作为证据出现在 staging `evidence/staging/`，不在此重复或扩大 |
| `/workspace/threebro/m0-review-20261125/evidence/`、`backup-redacted/` 下非必要副本 | 复核证据与脱敏备份；完整包已在 `cursor/m0-debug-record-2026-11-25-9767`。不把可能含结构/数据的 JSON、原始 TXT 再传一遍 |
| `/workspace/threebro/backups/`、`h1-staging-evidence-20261124.tar.gz`、`m0-acceptance-docs.zip`、`m0-review-20261125.zip`、`coffee-os-saas-p0-docs.zip` | 压缩包可能夹带凭据或库证据，禁止整包上传 |
| `/workspace/threebro/h1/logs/`、`snapshots/`、`auth_api_smoke.py` 等运行脚本若绑定环境 | 日志与私有探测脚本不入库 |

## 2. 运营、社交、花艺、内部配方（超出本次「平台开发资料」范围）

| 路径 | 原因 |
|------|------|
| `/workspace/threebro/internal-manual/` | 内部绝密配方手册 |
| `COF-00x/`、`FLO-*`、`floral/`、`publication-log.json`、`publish-manifest.json`、`publish-ready.md`、`final-posts.md`、`promo/`、`发布证据/` | 小红书/花艺/营销与发布记录 |
| 任何编号台账、weekly-fleet-verify、Bot 舰队核验 | 运营调度，不是平台仓库文档 |
| 烘焙配方、拼配比例、所谓「黄金中烘」公式 | 禁止写入本包新文档，也不从手册摘录 |

## 3. 已被 V1.2 Part E 取代的旧方案（盘点但不上传）

`/workspace/threebro/p0-ipad-miniprogram/` 全部文档（含写入能力、店员、新开批次、POS、微信小程序合同等）。现行权威是任务书 V1.2 Part E：Web SaaS + `/tablet` PWA，第一版在线只读，不开发原生 App，不改变现有 Web 工作台。把旧方案上传到 `docs/` 会与现行方向冲突。若将来需要存档，应放在单独的 `docs/historical/superseded/` 并加醒目标记，且须用户同意；本包不做。

## 4. 已在选定或密切相关 GitHub 引用上的文件

见 `MANIFEST.md` C 节。包括 main 文档树、staging 的 `docs/saas/` 与 `evidence/staging/`、PR #4 统一规格与门店 v3.3、PR #2 的 r8.2 审计、m0-debug 分支上的复核包。不重复上传，以免覆盖较新版本。

## 5. 本地较旧或重复的副本

- `saas-architecture/docs/saas/ARCHITECTURE-DECISIONS.md` 比 staging 旧  
- `integration/repo/docs/` 与 staging/main 对应文件 SHA 相同  
- `deliveries/*/final-evidence-*/docs/*` 中已与 main 的 `docs/ai-v12-*.md`、`docs/ui-efficiency-v2-p0.md` SHA 相同的文件  
- 统一规格 `.bundle` / `.patch`（PR #4 已有正文）

## 6. 二进制、补丁、演示截图、代码补丁

| 路径 | 原因 |
|------|------|
| `release-v0.9.0/v0.9.0.bundle`、各种 `*.bundle` | 大二进制；代码已在 GitHub |
| `h1/app-verify/h1-app-member-compat.patch` | 成员兼容已在 PR #5 代码中，不必再传补丁 |
| `/workspace/threebro/tablet-p1a/`、`tablet-p1a-ds/` 截图与 patch | Playwright 演示数据，时间为代理虚拟机 UTC；禁止带 `/opt/cursor` 路径。需要时由用户另决定是否作为「演示夹具」另传 |
| `sanxiongdi-coffee-ui-v1-phase1-*.bundle`、platform-screens 等设计导出 | 非本次文档补档范围 |
| 本地 `integration/repo/.git`、`.env.example` 已在仓库 | 不在本包重复；`.env` 本体禁止 |

## 7. 本包新文档也不会写入的内容

开发总结与下一步计划中：不写配方；不写连接 URI 或密码；不把 M0/H1/B8/P1-A/P1-B 标成已通过；不把项目 ref 再扩散一遍（既有补档原文若已包含则保持原样，并在扫描报告中注明）。
