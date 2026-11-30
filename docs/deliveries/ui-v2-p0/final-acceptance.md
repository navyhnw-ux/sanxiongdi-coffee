# UI V2.0 P0 最终交付验收

日期：2026-11-18，北京时间。结论：P0 受限开发版的交付证据可接收，390 首页溢出定点项已闭合；不是生产就绪，不是 V2.0 全部完成。

范围仅为验包、原日志/报告和截图核对。没有展开 bundle 源码、源码审计、运行项目或浏览器重测；未改代码、push、PR、合并、部署或执行迁移。旧包及原 acceptance.md 保留不覆盖。

## 最终交付物

目录：/workspace/threebro/deliveries/ui-v2-p0/

- sanxiongdi-coffee-ui-v2-p0-final-00e6aed.bundle，19,912,486 字节。SHA256：3a50c35d0493de98cf047b6de5f03547576e7dd938bd354704348eff5b0c8ac1，与预期一致。
- ui-v2-p0-final-evidence-00e6aed.zip，3,044,853 字节。SHA256：cedc31d2d7bcd755bfd54e7394b74ef03f78f6f95220368aab84efa488e06b41，与预期一致。
- 证据安全解压至 final-evidence-00e6aed/，先检查路径穿越、绝对路径、反斜线和符号链接。SHA256.txt 列出的 44 个文件全部匹配。

独立在临时空 bare 库 git bundle verify 退出 0，报告完整历史。未 clone、fetch、checkout 或 unbundle。list-heads 两条均为最终提交：

- 00e6aed25b620c1b5bb76d8e97c1996c14aab70e HEAD
- 00e6aed25b620c1b5bb76d8e97c1996c14aab70e refs/heads/cursor/ui-efficiency-v2-p0

上轮仅有 HEAD、未保留具名分支 ref 的打包限制也已解决。独立结果在 final-bundle-verification-00e6aed.json。报告仍以 r8.1/main 3ba847f 为基线，本轮未读取对象验证祖先或源码差异。

## 测试与构建

final-evidence-00e6aed/logs/vitest.log 第 61–64 行：34 files、129 tests passed。

退出码原文件：

- vitest.exit：VITEST:0。
- eslint.exit：ESLINT:0；eslint.log 静默无输出。
- tsc.exit：TSC:0；tsc.log 静默无输出。
- build.exit：BUILD:0。
- home-overflow.exit：0。

build.log 有编译、TypeScript 完成、70 页生成及优化完成记录。日志与退出码一致。此为开发方交付的执行记录，不是本轮独立重新跑测试。空 lint/tsc 日志不能单独证明通过，本评估结合退出码采用其成功结果。报告早期 120/126 项为历史阶段，最终以 129 项为准，不累计。

## 390 首页溢出定点证据

home-overflow.log 第 1–12 行提供实际浏览器断言输出：

- 普通首页 390：scrollWidth=390、innerWidth=390。
- 超长待办/数字夹具 390：scrollWidth=390、innerWidth=390。
- 普通首页 1440：scrollWidth=1440、innerWidth=1440。
- 超长夹具 1440：scrollWidth=1440、innerWidth=1440。
- 新建烘焙、采购入库、新建杯测、销售出库四枚按钮，在两个视口分别通过命中检测，记录高度均为 44px。

report/ui-efficiency-v2-p0.md 第 94–96 行说明原因为不换行内容及格子最小宽度撑开，修正为允许缩窄、长说明截断、数字和按钮文案换行；报告称未用隐藏整页滚动掩盖问题。代码机制来自开发方说明，本轮不独立核查 CSS。

已目视最终 screenshots/overflow-home-390.png：首页内容在手机宽度内，四枚快捷按钮完整可见，指标合理换行，长待办截断，未见明显重叠或水平裁切灾难。静态图与上述宽度断言相符。

可将上轮已知 552>390 首页溢出项标为本轮闭合。命中检测支持按钮区域没有被别的元素覆盖，不等于本轮把四个目标业务流程全部点击并完成；不扩大为所有页面、所有设备零溢出。

## 已完成范围与仍然保留的限制

本包仍只交付四个模块的 P0 效率界面：真实台账首页、烘焙一体工作台、批次列表、一页快速创建。P1/P2 及整体 V2.0 后续未完成。演示曲线必须注明演示，不称实时真机。

生产阻断未修，不因首页修复或 129 测试通过而消失：

1. 多 Lot 原核心第二行失败会留下第一行扣账。本轮 UI/HTTP 禁多行、409 拦截，不是核心事务修复；直接核心调用仍有风险。
2. 新 cancel 在没有可信服务端会话时 403 fail-closed。其他本地写 API 的角色鉴权缺口仍在，只读按钮禁用不能替代后端授权。
3. 事件核心仍非幂等；界面锁定及重读只缓解部分场景。
4. 云端 RLS、权限与同步、真实并发/真机未验证；未执行线上迁移。
5. AI 与 UI 两条开发线独立，尚未整合或联合回归，不把两边测试数相加。

这些限制不妨碍隔离环境审阅受限 UI 开发版，但阻止生产上线。本轮不再为美化或后续范围扩项返工。

## 建议用户摘要

“P0 效率 UI 受限开发版已完成备份，手机首页横向溢出已修复。390/1440 普通及超长内容测试均没有整页横向溢出，四枚快捷按钮高度 44px 且命中正常；129 项测试及 lint、类型检查、构建记录通过。没有上线，AI/UI 尚未整合；多 Lot 核心、鉴权、事件幂等和云端验证仍是生产限制。”

## 建议附件

- sanxiongdi-coffee-ui-v2-p0-final-00e6aed.bundle
- ui-v2-p0-final-evidence-00e6aed.zip
- final-acceptance.md

精选最终截图：

- final-evidence-00e6aed/screenshots/overflow-home-390.png
- final-evidence-00e6aed/screenshots/overflow-home-1440.png

工作台附图可选：

- final-evidence-00e6aed/screenshots/accept-with-curve-1440.png
- final-evidence-00e6aed/screenshots/accept-with-curve-390.png

曲线图须注明“演示数据”。上述工作台图是前轮保留的页面证据，不冒称本轮重新完成全部工作流验收。
