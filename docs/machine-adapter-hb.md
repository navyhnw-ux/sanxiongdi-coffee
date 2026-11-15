# 烘豆机适配层 · HB 只读（本轮）

## 目标

可扩展机型注册表 + **HB 直连只读** + **Cropster Excel / Artisan CSV 导入**。  
不发送控制命令（禁止 OT1/OT2/IO3/DCFAN/PID/DWRITE/AWRITE 等）。

## 机型目录

见 `src/domain/machine-registry.ts`。HB 标「已支持直连」；其余「已登记待适配」；通用文件导入可用。

## HB 直连

| 档位 | 驱动 | 串口 | 轮询 | 协议状态 |
|------|------|------|------|----------|
| Model S（M2S/M6S/L2S/L6S，2020-05 起） | CH34x | 115200 8N1 | ~2000ms | 按公开 TC4 + HB 通道映射实现 |
| Standard（M2/M6/L2/L6，2020-05 前） | CP210x | 9600 8N1 | ~4000ms | **波特率已核实；TC4 帧格式待真机确认** |

通道映射（HB 官方，本实现采用）：

1. 出风/排风 ET  
2. 进风 IT  
3. 豆温 BT  
4. 设备/环境或滚筒  

READ 应答：`ambient,chan1,chan2,chan3,chan4`（公开 TC4）。可发 `UNITS,C`。  
浏览器：Web Serial（Chromium）；不支持时中文提示。云端无真机 → 使用 **hb-tc4-simulator**（标「演示数据」）。

RoR：现有曲线引擎由 BT 样本计算，不假设机器直出 RoR。

## 导入

- Artisan CSV：既有解析器  
- Cropster `.xls`：`src/domain/cropster-xls-parser.ts` + `xlsx`  
  - 表名依据公开导出名 / 社区 Issue（Bean temperature、Exhaust temperature）  
  - 夹具：`fixtures/curves/cropster-demo-roast.xls`（**演示数据**，非真实账号）  
  - 解析失败返回业务中文原因；不把猜测映射写成已验证

## 页面

- `/production/machines`：目录 + HB 连机/模拟器控制台  
- 曲线页：支持 Cropster Excel 与 Artisan CSV  

## 界限与待真机确认

1. **Standard 是否完整 TC4**：未用真机核实；UI 标「协议待真机确认」，可试验 TC4@9600。  
2. 部分 HB 改装文档提到 `CHAN;1300` 双读切换——本轮按官方五字段 READ + 固定通道映射，不自动发 CHAN。  
3. Cropster 真实多语言表/事件表需真实样例回归。  
4. 未实现任何输出控制或自动烘焙。

## 参考（未复制 GPL 源码）

- TC4 `commands.txt`：READ / UNITS / CHAN 说明  
- https://artisan-scope.org/machines/hb/：驱动与机型分档  
- Cropster 表名变更：公开 Issue 讨论（Bean temperature 等）
