---
name: tbcoffee-visual-qa
description: 验收 Three Brothers Coffee OS 的可见前端改动，执行 Playwright 或浏览器检查、截图对比、响应式与性能复测，并整理 PR 证据。
---

# 前端视觉验收

1. 读取 [设计系统](../tbcoffee-design-system/SKILL.md) 和目标端规范。为受影响的页面列出关键路径、状态、视口及比较基线。已有页面用变更前截图或仓库已批准的快照，新页面用批准稿或当前任务定义的设计目标。
2. 复用仓库已有 Playwright 配置和测试账号或夹具。在一致的浏览器、视口、字体、主题和数据下运行。等待页面业务就绪与字体加载，稳定动态内容。按项目浏览器配置通过 Browser Harness 补做人工视觉核对。iPad 硬件及微信特有能力按目标端规范补验。
3. 截图前检查关键路径断言。根据改动覆盖默认、加载、空数据、失败恢复、长内容和键盘焦点，检查布局溢出、触控入口及主要交互。截图差异逐项与设计目标核对。
4. 涉及首屏资源、渲染或动画时，在一致条件下比较页面加载、布局偏移与交互表现。沿用仓库已有性能预算。
5. 修复差异后复跑受影响场景。更新快照前确认差异属于预期改动。交付时汇总路径、视口、对比截图、测试结果和仍待真机确认的事项。任务包含 GitHub PR 时把这些证据写入 PR。

## 仓库检查入口

在未配置云端连接的本地 Web 工作台运行 `npm run check:ui`。按需设置 `ACCEPT_BASE` 指向本地离线应用，用 `ACCEPT_CHROME` 指定现有 Chromium 或 Chrome，用 `ACCEPT_OUTPUT_DIR` 指定截图目录。未指定浏览器时使用 `npm exec -- playwright-core install chromium` 安装的 Chromium。CI 在生产构建后运行工作台检查，并保留截图和 JSON 结果。页面改动涉及 iPad 或小程序时，从各端 Skill 选择对应路径和设备验证。
