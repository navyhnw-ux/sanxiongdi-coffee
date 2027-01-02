# 目录上线检查 · #55

只读检查。用只读连接独立核准目标工作室 UUID 和 data_owner_id、原创建人、已验证 OWNER 后，将两个 UUID 分别设为 CHECK_STUDIO_ID 和 CHECK_DATA_OWNER_ID。用 npx --no-install vite-node scripts/check-storefront-contract.ts 生成 SELECT，禁止提交生成物。两环境不得复用 UUID。identity_mismatch 或 ambiguous_store 立即停止，禁止回退到同名店铺。

在 #56 使用 NODE_USE_ENV_PROXY=1 CHECK_PUBLIC_CATALOGUE=1 npx --no-install vite-node scripts/check-public-catalogue.ts。实测 7 款 19 规格全部 cloud_blocked / unavailable。管理端 503，官网 200 不代表可售。核对 Vercel 项目 sanxiongdi-coffee-beta，MP_CLOUD_GATEWAY_URL 只见于两个旧预览分支，未配置在生产和本次集成预览。Resend 变量存在不代表投递成功。

两环境均唯一匹配指定工作室，内部 SKU、可用成品批次、已激活店铺均为零。禁止按名称建店或用其他店铺替代。先在 Staging 核对店铺归属，再按 mp_product_id、mp_sku_id 关联本工作室的 product_id、internal_sku_id。名称、单位、克重、价格必须逐项匹配。只统计同工作室同所有者已放行且未预留成品。预览密钥不得进入生产。

保持消费者接口不变。网关不可用时显示暂不可售并保留购物袋，不创建订单。缺货与不可用分别处理。重试沿用原幂等键和载荷。正式变更另批，失败先停止下单、恢复旧部署和变量，保留新订单及库存流水。

## main 4dd33d1 集成补验

生产历史 33 行覆盖 28/36，缺少以下八项。Staging 50 行覆盖 35/36，另有十项名称与 #42 对应但未验证定义，不能直接复制或删除。以下仅供比较，禁止批量执行。

- 20261218081000_mp_order_positive_price.sql
- 20261227161903_atomic_staff_receipt_roast_issue.sql
- 20261228162417_atomic_staff_production_workflow.sql
- 20261228162542_staff_production_disambiguate_variables.sql
- 20261228163314_atomic_staff_master_data.sql
- 20261228163457_staff_issue_known_cost_lineage.sql
- 20261228163949_staff_retire_unsafe_legacy_production_rpc.sql
- 20261229160000_first_receipt_balance_lock.sql

Staging 仅缺最后一项。先核对 pg_get_functiondef、RLS、授权与迁移哈希，重点检查烘焙师写配方边界。保留 owner、manager 可创建发布的服务端限制，不能据此认定数据库已一致。维护窗口停写，逻辑备份加密并独立保存角色、Storage 对象及 Auth 配置。隔离恢复后核对用户、工作室、余额、流水、外键及角色拒绝路径。按顺序逐项预演并保留原函数定义和授权。异常先停单并回退应用，有新增流水时不得覆盖数据库。

找回密码模板 recovery.html 在 Staging 通过管理员配置后，先检查 SiteURL 指向隔离域名，邮件扫描 GET 不消费 TokenHash，真人确认后才验证。测试过期、重复点击和密码重置后旧会话。未配置前保留现有模板备份，未经授权不发信。
