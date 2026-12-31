# 目录上线检查 · #55

只读检查。用只读连接独立核准目标工作室 UUID 和 data_owner_id、原创建人、已验证 OWNER 后，将两个 UUID 分别设为 CHECK_STUDIO_ID 和 CHECK_DATA_OWNER_ID。用 npx --no-install vite-node scripts/check-storefront-contract.ts 生成 SELECT，禁止提交生成物。两环境不得复用 UUID。identity_mismatch 或 ambiguous_store 立即停止，禁止回退到同名店铺。

在 #56 使用 NODE_USE_ENV_PROXY=1 CHECK_PUBLIC_CATALOGUE=1 npx --no-install vite-node scripts/check-public-catalogue.ts。实测 7 款 19 规格全部 cloud_blocked / unavailable。管理端 503，官网 200 不代表可售。核对 Vercel 项目 sanxiongdi-coffee-beta，MP_CLOUD_GATEWAY_URL 只见于两个旧预览分支，未配置在生产和本次集成预览。Resend 变量存在不代表投递成功。

两环境均唯一匹配指定工作室，内部 SKU、可用成品批次、已激活店铺均为零。禁止按名称建店或用其他店铺替代。先在 Staging 核对店铺归属，再按 mp_product_id、mp_sku_id 关联本工作室的 product_id、internal_sku_id。名称、单位、克重、价格必须逐项匹配。只统计同工作室同所有者已放行且未预留成品。预览密钥不得进入生产。

保持消费者接口不变。网关不可用时显示暂不可售并保留购物袋，不创建订单。缺货与不可用分别处理。重试沿用原幂等键和载荷。正式变更另批，失败先停止下单、恢复旧部署和变量，保留新订单及库存流水。
