> 本文件是 2026-11-30 资料包的盘点记录。拟上传的文件已按清单写入本 PR；「尚未 push / 开 PR」等准备阶段措辞以 `DEV-SUMMARY.md` 第 6 节为准。

# 密钥扫描报告（SECRET-SCAN）

扫描时间：2026-11-30 Asia/Shanghai。  
范围：所有拟上传文件，包括 `copies/` 下 22 个文件，以及 `docs/status/2026-11-30/DEV-SUMMARY.md`、`NEXT-PLAN.md`，并在定稿后对 `MANIFEST.md`、`EXCLUDE.md`、本文件再扫一遍。

## 方法

对全文做正则检索（大小写不敏感，视模式而定），至少包括：

- `password=`
- `DATABASE_URL`
- `service_role`（作为密钥赋值，而非名词讨论）
- `anon key` / `SUPABASE_ANON` / `SUPABASE_SERVICE_ROLE_KEY=` 后的值
- `postgres://` / `postgresql://`
- JWT 形态（`eyJhbGci` 及典型三节 token）
- `cookie=` / `Cookie:`
- 私钥头 `BEGIN … PRIVATE KEY`
- `sb_secret_` / 常见 `sk_live_` / `ghp_` 等

命中行在本报告中只保留模式名称与脱敏摘录，不写出秘密值。扫描脚本不会把密钥打印到终端完整值中。

## 拟上传文件结论

**未发现**密码赋值、`DATABASE_URL`、`postgres://` 连接串、JWT、cookie 值、私钥或 `service_role` / anon key 的实际密钥字面量。

下列为**非密钥、但扫描器会碰到的词**，予以披露：

| 文件 | 性质 | 处理 |
|------|------|------|
| `copies/docs/m0/brief.md` | 出现项目 ref；正文讨论「不要把 service_role key 复制到本地 / 客户端」 | 保留。无 key 字面量 |
| `copies/docs/h1/security-definer-matrix.md`、`REPORT.md` 等 | Staging 项目 ref；讨论 Advisor / SECURITY DEFINER / `service_role` 角色名 | 保留。无 key 字面量 |
| `copies/docs/audit/members-vs-studio-v0.9.0.md` | 生产项目 ref；「只读 SQL，只统计数量」 | 保留。无连接串 |
| `copies/docs/releases/v0.9.0-RELEASE.md` | Vercel 部署 id、本地备份路径、r82 迁移「已应用」记载 | 无密钥；事实冲突见总结第 7 节 |
| `copies/docs/reviews/ai-*-source.txt`、评审稿 | 设计文本 | 无 token 形态命中 |
| 两份新文档 `DEV-SUMMARY.md`、`NEXT-PLAN.md` | 刻意不写连接串、不扩散项目 ref | 定稿后复扫应无密钥 |

`service_role` 作为 Postgres/Supabase **角色名或禁止事项**出现在多份既有技术文档中，不视为泄露。

## 已排除文件中的相关命中（不上传）

旧 `p0-ipad-miniprogram` 文档多处讨论「网关不得持有 service_role」。这些文件因方向过时已整体排除，见 `EXCLUDE.md`。  
m0/h1 的 private、backup、export_prod、pgdata、sql dump、tar.gz/zip 未纳入上传集，也未把其中内容复制进新文档。staging 上已有的 `evidence/staging/` 可能含结构快照，本包不追加、不展开。

## 残留风险（诚实说明）

- 项目 ref 出现在拟补档的既有审计/H1/M0 brief 中。任务要求「已在既有非密钥文档中的项目名可以使用，但尽量少扩散」。新写的两份文档不再写具体 ref。是否仍上传那些既有文档，由用户在开 PR 前决定；本包默认保留，因为它们是平台工作记录的一部分，且未含密钥。  
- 未对二进制、zip、tar.gz 做解压扫描，因为它们已被排除。  
- 若日后有人把本包与排除目录打包在一起推送，本报告不能为那次错误推送背书。

## 对本报告自身的复扫

定稿后对整个资料包再扫时，仅 `SECRET-SCAN.md` 因列举检索模式而命中 `password=`、`postgres://`、`SUPABASE_SERVICE_ROLE_KEY=` 等字样，均为说明文字，不是密钥。`copies/` 与两份新文档无此类严格命中。
