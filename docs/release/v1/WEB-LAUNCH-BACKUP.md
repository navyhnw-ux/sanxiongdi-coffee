# Web 内部正式版备份与恢复执行单

生产项目 `ehtorkecueqatwympgsy`，目标是已批准且与生产完全隔离的 Supabase/PostgreSQL 实例。上线窗口开始后暂停经营写入，留存正在处理的订单和预留清单，再生成备份。当前 Free 计划保留原状。

## 批准与权限

- 生产管理员批准一次性连接和数据导出。使用支持 PostgreSQL 17 的 pg_dump 与 pg_restore，通过 TLS 直连或 session-mode pooler。执行身份须能读所有选定表、序列及完整租户数据，并能在默认 `row_security=off` 下完成转储。普通应用 JWT、浏览器密钥、仅有连接权限的账号无法完成这个任务。
- 使用生产只读连接或强制默认只读的会话。凭据由项目管理员经受限密钥库提供，用环境变量 `PGSERVICE` 与权限 0600 的凭据文件加载。执行单仅保存目标引用、执行者和审批号。恢复操作者只持有隔离目标写入权限。
- 加密附件需经审批独立于仓库保管，限定恢复人员和留存期。身份密码哈希与经营隐私按生产数据保护。禁止上传明文、客户字段、数据库 URL、密钥或哈希内容到 GitHub、普通日志或聊天。

## 备份范围及命令

保留公开业务 schema、private 授权与审计、迁移历史，以及 Auth 用户与身份关联数据。存储对象需另行清点及备份对象本体。当前生产只读预检未发现 Storage bucket。隔离恢复使用已有托管 Auth schema，不覆盖提供商的 DDL。Auth 仅恢复用户和身份记录，隔离环境中的现有测试会话保持隔离。由提供商管理的函数、角色和扩展先记录版本与授权，再在隔离目标用受支持的方式建立。Vault、SMTP、支付和应用密钥另由密钥库管理。

下面命令在已核准的操作机执行。由值班人确认 `PGSERVICE` 指向生产、TLS 校验已启用、`RECOVERY_RECIPIENT` 是恢复组批准的 age 公钥、`BACKUP_PREFIX` 是受限目录内并且尚未使用的路径。先检查暂存路径与目标皆不存在。

```bash
set -euo pipefail
umask 077
export PGOPTIONS='-c default_transaction_read_only=on'
test ! -e "${BACKUP_PREFIX}.business.dump.age"
test ! -e "${BACKUP_PREFIX}.auth.dump.age"
# 在同一个 psql 只读事务里导出快照，并保持连接直到两个 pg_dump 完成。
# BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
# SELECT pg_export_snapshot();
# 将返回值通过同一操作机赋给 SNAPSHOT。最后以 ROLLBACK 结束导出会话。
pg_dump --no-password --format=custom --snapshot="$SNAPSHOT" \
  --schema=public --schema=private --schema=supabase_migrations \
  | age -r "$RECOVERY_RECIPIENT" -o "${BACKUP_PREFIX}.business.dump.age"
pg_dump --no-password --format=custom --data-only --snapshot="$SNAPSHOT" \
  --table=auth.users --table=auth.identities \
  | age -r "$RECOVERY_RECIPIENT" -o "${BACKUP_PREFIX}.auth.dump.age"
sha256sum "${BACKUP_PREFIX}.business.dump.age" "${BACKUP_PREFIX}.auth.dump.age"
```

迁移前生产可能尚未创建 `private` 或所选业务 schema。先用 `to_regnamespace` 核对并仅移除不存在的 schema 参数，记录实际范围。转储、加密和完整性校验均成功后，再为加密文件附审批号、快照时间、数据库版本、备份范围、哈希和操作者。失败产物标为无效，不进入恢复流程也不启动迁移。

## 隔离恢复验收

1. 检查目标与生产引用不同，网络隔离并禁用真实邮件、支付、外部 webhook 和正式 AppID。由恢复组校验加密文件哈希，安全解密，使用 `pg_restore --list` 复核表、ACL 和顺序。恢复机的临时文件必须位于加密且受限的存储。
2. 先恢复业务档案 pre-data，再恢复 Auth 数据与业务数据，最后恢复 post-data 约束和 ACL。使用具备对应角色的干净隔离目标，针对托管预建 schema 和对象审阅恢复目录，保留提供商对象。遇到冲突停止并记录，不用 `--clean` 或忽略错误。“已恢复”以 `--exit-on-error` 的执行记录与验收结果为准。
3. 对照生产快照的表行数、迁移历史、原工作室 UUID、Owner、预留与库存账本总计，验证声明的 RLS、跨工作室拒绝与未授权访问。隔离 Auth 禁止真实邮件投递，使用专门的隔离账号做登录、切换、库存及订单探针。记录恢复时间、恢复点、隔离目标、核验结论和销毁日期。
4. 只有在恢复签字和托管 Web 功能与性能验收通过后，才按 [15 项迁移清单](production-migrations.sha256) 和 [审批与回滚方案](PRODUCTION-APPROVAL.md) 进入正式迁移及授权。不靠恢复旧快照覆盖已产生的新订单。

iPad 手动称重可随内部 Web 单列复核。电子秤、打印机、微信体验版和官网分别验收，不列为 Web 发布的硬件依赖。正式收费保持关闭。
