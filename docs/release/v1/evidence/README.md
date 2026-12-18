# V1.0 验收证据

| 文件 | 环境与结论 |
| --- | --- |
| last-bag.log | Chromium 经 iPad HTTP 与真实 WeChat Edge 处理器并发，连接隔离 Auth/PostgREST/PostgreSQL。消费者会话、硬件输入均为合成。一个预留成功，另一渠道收到库存不足；双方取消和重试后，余额及流水一致。 |
| auth-postgrest.log | 真实隔离 GoTrue/PostgREST 的审批并发、邀请与最后一个 Free 成员席位、旧令牌停用、会员到期及内部授权。 |
| web-inventory.png、ipad-quality.png | 上一 RC 同批次 Chromium 界面，使用隔离 PostgreSQL 合成批次。 |
| wechat-public-trace.png | H5 实际运行，使用公开溯源合成数据；微信真机不在本图覆盖范围内。 |
| previous-rc-targeted.log | 上一 RC 专项本地测试。沙箱账单、角色和试用边界、柜台与云桥模型运行记录。 |

生产用户完整 UUID、邮箱、现场客户资料及上线批准信息保存在受限审批记录。公开证据仅保留合成数据和流程。历史 CI 见 [39e32af 的完整检查](https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/49049644907)。

## 页面与响应时间

- Web 开发态浏览器巡检 32 个主要入口返回 200 并显示内容。平台入口用隔离工作室账号观察权限界面，平台管理员审批的真实路径见 Auth 验收。
- iPad 初巡发现 1,194 px 横屏溢出，并在开发态捕获包装列表的 Webpack 加载错误。修复壳盒模型后使用正式构建方式重跑，13 个 iPad 页面均返回 200、可见内容正常，文档宽度均为 1,194 px。导航至 DOMContentLoaded 中位 1.21 s。包装已附正式构建截图。
- 最新 H5 本地构建在 390 px 模拟视口检查 16 个路由，均加载且无捕获的页面错误。导航至正文采样中位 0.68 s（含 200 ms 等待），使用只读合成 BFF。
- Web 与 iPad 的写入逻辑通过同批次、最后一袋及取消重放实测。页面巡检不等于遍历所有表单分支。时间取自 Cloud 隔离运行与测试数据，不代表正式环境负载或设备延迟。
