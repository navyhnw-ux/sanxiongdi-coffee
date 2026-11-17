# COF-AI-V12 验证报告（完整日志，非 tail 掩盖）

时间：2026-11-18（北京时间）  
分支：`cursor/ai-analysis-v12-6c81`  
日志目录：`/opt/cursor/artifacts/ai-v12-logs/`

| 检查 | 退出码 | 日志文件 |
|---|---|---|
| `npm test` | **0** | `test-full.log` / `test-exit.txt` |
| `npm run lint` | **0** | `lint.log` / `lint-exit.txt` |
| `npm run typecheck` | **0** | `typecheck.log` / `typecheck-exit.txt` |
| `npm run build` | **0** | `build.log` / `build-exit.txt` |
| `npm run check:migrations` | **0** | `migrations-check.log` |
| remote migration align（样例） | **0** | `migration-align.log`（仅提示 r82_* 待用户 apply） |

测试规模：`55` files / **`189` tests passed**（含新增行为：快照失效、实体去重、实验/经验晋升、手算 DTR、LLM mock 非法响应）。

说明：使用 `set -o pipefail` 并将完整 stdout/stderr 重定向到日志文件后再 `echo EXIT:$?`；不以 `| tail` 作为唯一判定。

未执行任何线上 migration；未 push。
