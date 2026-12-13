# V1.0 验收证据

| 文件 | 环境与结论 |
| --- | --- |
| last-bag.log | Chromium 经 iPad HTTP 与真实 WeChat Edge 处理器并发，连接隔离 Auth/PostgREST/PostgreSQL。消费者会话、硬件输入均为合成。一个预留成功，另一渠道收到库存不足；双方取消和重试后，余额及流水一致。 |
| auth-postgrest.log | 真实隔离 GoTrue/PostgREST 的审批并发、邀请与最后一个 Free 成员席位、旧令牌停用、会员到期及内部授权。 |
| web-inventory.png、ipad-quality.png | 上一 RC 同批次 Chromium 界面，使用隔离 PostgreSQL 合成批次。 |
| wechat-public-trace.png | H5 实际运行，使用公开溯源合成数据；微信真机不在本图覆盖范围内。 |
| previous-rc-targeted.log | 上一 RC 专项本地测试。沙箱账单、角色和试用边界、柜台与云桥模型运行记录。 |

生产用户完整 UUID、邮箱、现场客户资料及上线批准信息保存在受限审批记录。公开证据仅保留合成数据和流程。历史 CI 见 [39e32af 的完整检查](https://github.com/navyhnw-ux/sanxiongdi-coffee/actions/runs/49049644907)。
