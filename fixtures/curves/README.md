# 曲线 Fixture

- `artisan-ethiopia-sidama-demo.tsv`：**演示数据**（合成），形态对齐 Artisan CSV 导出（Tab 分隔，含 Date/Unit/事件头 + Time1/Time2/BT/ET/Event）。
- `cropster-demo-roast.xls`：**演示数据**（合成）。按公开/社区可核实的 Cropster 导出结构生成：
  - 工作表 `Curve - Bean temperature`、`Curve - Exhaust temperature`（两列 Time / Value，首行单位 Celsius）
  - `Events`：Charge / Yellow / First Crack / Drop
  - **不是**真实 Cropster 账号导出；解析器版本标注 `cropster-xls-v1-unverified-fixture`。

非客户隐私上传；用于解析器与 RoR/质量报告回归。
