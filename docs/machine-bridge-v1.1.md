# 烘豆机只读桥接接口

桥接端使用专用 Supabase Auth 用户及该项目的公开客户端密钥。管理员为专用 Auth 用户设置服务端 app metadata 的 machine_studio_id。工作室 Owner 在设备页选择品牌，输入原烘豆机编号及专用 Auth 用户 UUID，并将登记返回的设备 UUID 写入桥接器。桥接用户无需加入工作室。凭据只在桥接设备的本地密钥库保存。设备停用时设置 `disabled_at` 并撤销 Auth 会话。

发送 HTTPS POST 到 Supabase 的 `/rest/v1/rpc/machine_bridge_ingest`，携带该设备 Auth 的 Bearer 令牌及 publishable key。发送 JSON：

```json
{
  "p_device_id": "357b390a-1a23-43b3-a54b-aeb8b0fea1d3",
  "p_stream_id": "97c1f066-490d-4b28-9973-a8f903e531bc",
  "p_batch_id": "batch-id-from-coffee-os",
  "p_samples": [
    {"sequence": 0, "capturedAt": "2026-12-18T08:00:00Z", "readings": {"BT": 185.2, "ET": 203.5, "RoR": 7.4, "IT": 210, "Ambient": 25, "Power": 50, "Airflow": 40, "DrumSpeed": 55}}
  ]
}
```

- 温度使用摄氏度，RoR 使用 °C/min。Power、Airflow 使用百分比，DrumSpeed 使用 rpm。扩展字段使用带字母前缀的英文数字下划线键，值为 JSON 数字。发送 UTC ISO 8601 时间。
- 每次最多 200 个采样和 128 KiB。每个采集会话持久保存固定 stream UUID 和递增序号，重启或重连时重用原序号，收到成功确认后再移除本地待上传数据。同键同内容可重放。同键不同内容返回冲突并回滚整个请求。独立心跳发送空数组即可。
- 批次的工作室和烘豆机均由数据库验证。工作室成员可查看已登记设备和对应批次最近 300 个点。完整采样保存在工作室批次记录中。Web 从生产设备页访问，iPad 从首页进入。
- 保留旧 HB Web Serial 操作和文件导入。HB、Kaleido、Santoker、Probat、Giesen 需桥接端真机联验。Aillio、Loring、Diedrich、Toper、Ikawa、Stronghold 保留已有机型登记。由桥接端实现厂家数据读取适配，云端协议只接收数据。

## 连接记录

Web 与 iPad 设备页按需读取最近 20 条连接事件，包括登记、首次心跳、间隔至少 90 秒后恢复心跳、停用和启用。普通连续心跳只更新最近在线时间。日志从迁移启用后开始采集，工作室成员才能读取对应设备的记录。

用 `psql -v connection_history=true -f scripts/check-machine-telemetry-postgres.sql` 在已安装设备与连接记录迁移的隔离库验证。Staging 托管迁移版本为 `20261220011834`，隔离事务测试通过并已回滚测试数据。
