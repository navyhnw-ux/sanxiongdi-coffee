# iPad 页面与功能完成度

基线 `ccf19fe`。分支 `cursor/ipad-release`。未登录的本地 Chrome 截图不能代替 Staging 会话。支付状态保持 `offline_pending` / 待商家确认。

| 页面 | 角色 | 完成度 | 状态 | 说明 |
| --- | --- | --- | --- | --- |
| `/tablet/home` 烘焙师 | 烘豆师、只读 | 今日炉次、继续当前批次、新建计划 | 部分 | 曲线只在批次详情，内部可见 |
| `/tablet/home` 店员 | 可写角色 | 称重、订单、预烘焙、库存、扫码入口 | 部分 | 同屏结算在 `/tablet/counter` |
| `/tablet/home` 管理 | 老板、管理 | 库存、异常与杯测、生产进度、销售概况 | 部分 | 烘豆师和只读看不到管理导航 |
| `/tablet/roast` `/tablet/roast/[id]` `/tablet/roast/new` | 可写 | 沿用既有烘焙流程 | 已有 | 本分支不重做领料事务 |
| `/tablet/batches` `/tablet/batches/[id]` | 全部 | 批次与曲线 | 已有 | 曲线不进顾客页 |
| `/tablet/inventory` | 全部 | 生豆、熟豆只读 | 已有 | 不在客户端做成本核算 |
| `/tablet/packaging` | 可写 | 包装与成品 | 已有 | 沿用包装表单 |
| `/tablet/quality` | 可写可看，只读不可提交 | 列表、评分、放行确认 | 部分 | 未登录看不到提交表。Staging 会话 NOT TESTED |
| `/tablet/counter` | 可写 | 左商品搜索、中称重规格、右订单结算 | 部分 | 导航在横屏收到顶栏。未绑定不能结算 |
| `/tablet/stock` | 可写 | 待烘领料、生豆入库 | 部分 | 走现有领料和入库接口。成品扣减仍在称重 |
| `/tablet/orders` | 可写确认草稿 | 现场订单、预烘焙入口 | 部分 | 不标记支付成功 |
| `/tablet/preorders` | 可写 | 接单与发货 | 已有 | 沿用商户接口 |
| `/tablet/scan` | 全部 | 短码查询、追溯标签 | 部分 | 无记录写「暂无记录」。真机扫码 NOT TESTED |
| 外设 | — | 秤文解析、串口、手动、模拟读数 | 部分 | 未接真机不得标通过 |
| 组件 | — | `src/components/tablet/ui` 按钮、字段、确认层 | 部分 | 不改 Web Design System，不与小程序共用文件 |

登录态：以上「部分」里的写入按钮在未登录或未连接云端时保持不可用。这是本地实测，不是 Staging。

## 云端 RC 浏览器验收

使用独立 SQLite 库保留真实柜台页面、商品选择和三栏布局。浏览器用合成工作室、客户、库存和可重复的响应丢失驱动柜台界面。模拟称重只验证显示，实测重量输入才允许触发结算请求。测试不连接支付，也不写入 Supabase。

```sh
review_dir=$(mktemp -d)
SQLITE_PATH="$review_dir/tablet.sqlite" npx tsx scripts/seed-tablet-counter-review.ts > "$review_dir/fixture.json"
SQLITE_PATH="$review_dir/tablet.sqlite" npm run dev
```

在另一终端将 `TABLET_FIXTURE` 指向上面的 JSON，再运行 `node scripts/tablet-counter-review.mjs`。可用 `TABLET_REVIEW_BASE` 配置本机端口，`TABLET_REVIEW_CHROMIUM` 配置 Chromium 路径，`TABLET_REVIEW_OUTPUT` 指定截图目录。

验收覆盖 viewer 和无柜台权限的拒绝、模拟重量禁用结算、断线后按原请求键和原请求体建单、切换工作室时隐藏重放、预留响应丢失后找回同一预留和出库响应丢失后核对已完成订单。秤测试使用串口数据流，标签测试使用打印适配器。iPadOS、真实电子秤、实际打印机、云端履约并发和真实支付仍需对应设备或隔离联调环境。
