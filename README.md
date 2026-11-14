# 三兄弟咖啡烘焙一体化管理平台

独立烘焙师 / 小型工作室用的生产—库存—经营管理 Web 应用（V2.2 规格 Sprint 0）。

## 当前能力（Sprint 0）

- 设计系统：深咖啡绿 + 暖砂底，手机底部导航 / 桌面侧栏
- 四级入口：工作台、生产、库存、经营
- 工作台：今日概览、快捷操作、待处理、最近活动（标注为**演示数据**）
- 生豆库存列表与详情：在库 / 预留 / 可用分开展示
- 领域纯函数：可用库存、烘焙损耗、阶段指标、RoR 局部回归（含单元测试）

尚未接入：Supabase、真实库存过账、曲线导入、杯测评分、订单出库。

## 本地运行

```bash
npm install
npm run dev
```

默认开发端口：`3847`。

## 检查

```bash
npm run test
npm run lint
npm run typecheck
npm run build
```

## 技术栈

Next.js · TypeScript · Tailwind CSS · shadcn/ui · Vitest

后续 Sprint 按规格接入 Supabase（RLS、库存事务、曲线文件存储）。
