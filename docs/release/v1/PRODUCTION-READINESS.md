# Coffee OS V1.0 上线准备与验收

功能冻结基线为 PR #28 的 `a02c61f`。官网基线为 PR #3 的 `59044b7`。以下是正式上线前的记录，正式写入仍走[审批与回滚方案](PRODUCTION-APPROVAL.md)。

## 生产只读预检

2026-12-13，`https://app.tbcoffeeos.com/login` 返回 HTTP 200，从已发布的客户端读取到 Supabase 项目引用 `ehtorkecueqatwympgsy`。该项目为 ACTIVE_HEALTHY，PostgreSQL 17.11。Staging 项目引用为 `dcxnzyylpzjnalqdpwpt`。

| 项目 | 实际观察 |
| --- | --- |
| 历史 | 18 条托管记录覆盖 13 个权威迁移；余下 15 项待应用 |
| 目标账号 | 唯一、邮箱已验证、未封禁，存在原 profile |
| 工作室 | 两个工作室都有在任 Owner；目标仍为既有工作室与原 UUID，拟用名称无冲突 |
| 数据归属 | 58 张含 studio_id 的表共 4 行，分别为两条成员关系和两个库位；无空或孤立工作室归属，两个库位的 owner 均匹配其工作室创建者 |
| 库存与订单 | 生豆余额和流水、成品批次及预留和流水、微信店铺和订单均为 0 行 |
| 权限与配套 | 带公共读权限而未启用 RLS 的 public 表 0；未验证 public 约束 0，Storage bucket 0，Realtime 发布的 public 表 0。生产尚无平台管理员表、内部权益表及 Edge 函数 |
| 备份 | 组织 Free 计划；按 Supabase 文档，Free 应自建离线逻辑备份。当前连接器不能读取实际快照与 PITR 保留窗口，也不能核实操作人的恢复权限。数据库的 archive_mode=on 无法证明存在可恢复时间点 |

完整账号及工作室 UUID 只进入受限审批附件。现有生产数据规模按本次查询记录，维护窗口执行前重跑。托管备份和可恢复性继续作为上线门槛。[Supabase 备份文档](https://supabase.com/docs/guides/platform/backups)

## 升级顺序与回滚

1. 核对[实际迁移历史](evidence/production-migration-history.json)和 [15 项迁移顺序与 SHA-256](production-migrations.sha256)。仓库根目录执行 `sha256sum -c docs/release/v1/production-migrations.sha256`。远程历史含已应用的拆分和别名，避免直接 `db push`。迁移前暂停业务写入并确认在途订单已处理，重读历史和数据归属。`mp_gateway_consumer_sessions` 至 `studio_order_create_idempotency` 共九项历史缺口和 Authentication V2 至原子库存六项一起检测并在审批后依序提交 SQL 与迁移记录。任何步骤失败即暂停并记录最后已提交项。
2. 生成加密离线备份，保留逻辑数据、角色权限和 Auth 关联，记录哈希。由获授权人员在已有隔离目标实际恢复并记录恢复点、耗时、权限校验和账本合计。如果有 Storage 对象，独立备份对象本体。审批核对有效恢复点、值班负责人和切换窗口。
3. 数据库更新后核对保留的目标 UUID 和原在任 Owner。运行 [Bootstrap](../../../supabase/templates/bootstrap-studio-owner-v3.sql) 默认预演，确认无平台管理员、无内部授权且已有 profile 的默认工作室为 NULL，保存审批前后快照和新授权的 `granted_at`。凭批准分别开启平台管理员和原工作室授权，保持 `require_existing_owner=true`。
4. 应用、Edge 与官网先保持内部入口；官网的 CMS 发布结果应保持咨询模式，支付保持关闭。平台管理员继续通过自己的工作室成员关系访问经营数据。部署后追加 Web/iPad/微信健康探针与库存对账，完成后再开放写入。
5. 若仅撤销这次首次授权，在确认没有后续管理员、授权、名称或默认工作室变更后使用 [授权回滚 SQL](../../../supabase/templates/rollback-v1-initial-bootstrap.sql)。脚本要求目标 UUID 与发布回执时间戳匹配，默认回滚事务；只有在审批后传 `-v apply=true` 才提交。保留原 Owner 和业务归属。迁移后若有新订单，先停写并对账，避免直接用旧快照覆盖新业务。详细步骤见[审批与回滚方案](PRODUCTION-APPROVAL.md)。

## 集中审批与现场验收

- Supabase 项目或组织管理员提供实际备份与恢复权限证据，确认经验证的恢复点。若现有能力只能离线逻辑备份，批准受限导出和隔离恢复。付费备份或新增项目需单独批准。
- 现场执行 iPad Safari 安装、角色切换、电子秤与打印机连接并签字。iPad 入口为 Web 同一部署的 `/tablet`，从 Safari 添加到主屏幕。逐项步骤见[真机操作指引](DEVICE-ACCEPTANCE.md)。
- 微信管理员核对已登记 AppID 和隔离 HTTPS 网关的合法域名，配置体验成员、上传并生成体验二维码。真机通过后才提交微信审核。现有正式域名切换、正式数据库写入、网站发布保持待批。真实收费关闭。

## 已完成的自动化核查

- 生产已登记的 13 项按历史顺序在隔离 PostgreSQL 重建。余下 15 项在事务内完成演练并回滚，再在同一隔离库应用。授权脚本连续执行两次只产生一组授权变更。回滚预演和执行均通过，原工作室 UUID 和 Owner 保留。
- 在既有候选构建上重新通过真实 Auth、Mailpit、审批并发、两个工作室、错误邀请邮箱、重复接受和工作室权限的 Chromium 自动化验收。
- [a02c61f 的完整 CI](https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/49078697737) 通过。已有三端完整路径、末袋竞争、权限与页面证据见[验收证据](evidence/README.md)。iPad Safari、蓝牙秤、打印机、微信体验版与正式负载仍须现场验收。
- 官网的候选构建在隔离 CMS 实测发布内容为空，软件会员页仍显示咨询。正式官网由审批后部署。

### 响应性能复测

隔离浏览器批量复测出现库存、烘焙和 iPad 包装页面的间歇性延迟。单会话复核返回 HTTP 200，iPad 首页 4.08 秒、包装 4.93 秒、Web 库存 13.87 秒。比较同一隔离工作室和相同库存/订单行数时，串行查询的两次结果为 10.79、17.92 秒，试验性并发查询为 11.16、10.84 秒。页面端未稳定加速，已撤回试验性改动，继续使用冻结基线的应用代码。试验版本真实同批次复测通过 Web 收货、iPad 领料烘焙和杯测放行，随后请求超时，不能替代既有隔离同批次通过记录。

放行前在授权的托管候选环境串行复测库存、烘焙、iPad 包装和同批次流程。应记录阶段耗时、5xx/超时及账本变化，确认页面响应和操作可接受后签字。
