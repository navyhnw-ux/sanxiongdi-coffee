# 给云开发的 H1 集成说明（设计建议 / 静态审查）

## 仅可参考/集成，不代表生产执行授权

- 唯一实测环境 dcxnzyylpzjnalqdpwpt。本地仓库未修改、未 commit/push。
- 原始基线 M0 本地 commit 8b09f620266da9801a7bd4383f4cc118f59ccdc2（含文档证据，业务 tree 与 b5e2ad1 一致）。本轮无代码提交。
- 输入：`sql/h1-apply.sql`、`sql/h1-rollback.sql`、`sql/h1-tests.sql`、REPORT.md、完整 logs/snapshots（不要把 private/ 纳入 Git）。
- SQL 文件是演练脚本，不是已批准的仓库 migration。云开发按仓库约定生成迁移文件，保留 rollback；不动 Q2/Q3/Q4，生产禁止执行。
- apply 不是盲重放幂等脚本（CREATE TRIGGER 未 IF NOT EXISTS）；从基线执行一次，或先按配套 rollback 恢复再执行。包含 BEGIN/COMMIT，集成进迁移工具时注意外层事务，不要掩盖错误。

## 最小 API 差异（src/app/api/studio/members/route.ts:84–135，静态审查）

PATCH 当前只拿到 user 后直接按 memberId UPDATE，RLS 拦下 0 行仍返回 ok:true；DB trigger 已使 manager 修改 owner 返回 42501，补数据库防线不要求应用才能拒绝真正越权。但建议同一 H1 合并时：
1. 服务端查询并验证当前操作者在**目标成员所属 studio** 的 active membership；不能只取 .limit(1) 第一条、不能信任前端角色。
2. 对 manager 授予 owner、变更 owner 行 role/status 的请求明确返回 403；不能让路由使用 service_role 绕过本次修复。
3. UPDATE 后 `.select(...).maybeSingle()` 或等效 affected-row 检查；0 行应报禁止/不存在，不应 ok:true。
4. 接受邀请 RPC 返回的是**实际保留的角色**，应用不可再用旧邀请的 role 覆盖本地状态。
5. 保持现有 UI/路由/业务规则；不要借此改“当前工作室”产品、注册触发器或租户解析器（未在本次范围）。

## 必须后续运行（本执行器未运行）

- Vitest、tsc --noEmit。
- Web 登录 → owner 邀请 → manager/roaster/viewer 接受与列表显示 → 撤销/过期/重复接受 → manager 操作 owner 的错误显示 → owner/manager 管普通成员 → 权限拒绝/0 行响应。
- Web 库存关键链路冒烟（S3 完全未动；SQL 临时空单据只能证明 auth/幂等依赖，不替代业务回归）。
- S12 控制台配置与弱/泄露密码验证，staff 标未覆盖。
- 不复现生产漏洞，不推 main，不部署，不对生产执行本 SQL。

## 权限作用域

- 现有 public/private SECURITY DEFINER：只撤 PUBLIC/anon；显式 authenticated 保持（新 guard 不暴露）。
- postgres 新函数默认 deny：全局去 PUBLIC 自动 EXECUTE、public/private 去 anon/authenticated 自动 EXECUTE；service_role 默认授权未改。其他平台 owner 的默认 ACL 不动，避免误伤平台。
- platform ensure_rls 的**函数体和事件触发器均未改变**，只按 S4 撤 anon/PUBLIC EXECUTE。这不是 Q2 仓库处理方案的裁决。
- 角色顺序 viewer < roaster < manager < owner 只用于“邀请不得降级既有较高角色”。接受已有 removed 身份的角色保留沿原函数恢复 active 的行为，未扩展业务生命周期规则；产品若要改变需单独审。
