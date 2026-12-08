<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

### 前端工作流

- 可见界面改动先读 [设计系统 Skill](.agents/skills/tbcoffee-design-system/SKILL.md) 和对应端的 Skill。项目令牌和组件以 [设计规范](docs/design-system.md) 为准。
- 在提交界面改动前按 [视觉验收 Skill](.agents/skills/tbcoffee-visual-qa/SKILL.md) 复测受影响的页面，并在 PR 里附上视口、截图和交互检查结果。CI 的工作台检查覆盖 390px 和 1440px。
