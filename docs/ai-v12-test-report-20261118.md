# COF-AI-V12 验证报告（完整日志，非 tail 掩盖）

时间：2026-11-18 01:44 Asia/Shanghai（定点验收收尾）  
分支：`cursor/ai-analysis-v12-6c81`  
绿建代码 HEAD：`d873e2bd38e4e6e078e27167a199bd53b89340ce`（短 `d873e2b`）  
打包 tip：见证据包 `logs/verify-meta.txt` / bundle HEAD  
日志目录：`/opt/cursor/artifacts/ai-v12-logs-d873e2b/`

| 检查 | 退出码 | 日志文件 |
|---|---|---|
| `npm test` | **0** | `test-full.log` / `test-exit.txt` |
| `npm run lint` | **0** | `lint.log` / `lint-exit.txt` |
| `npm run typecheck` | **0** | `typecheck.log` / `typecheck-exit.txt` |
| `npm run build` | **0** | `build.log` / `build-exit.txt` |
| `npm run check:migrations` | **0** | `migrations-check.log` / `migrations-check-exit.txt` |

测试规模：`56` files / **`195` tests passed**。

本轮定点补测要点：

1. `approved_knowledge` 缺有效杯测/曲线 → 拒绝，状态保持 `pending_review` / `observational_archive`
2. 合格夹具：非 demo 杯测（批次匹配）+ 非 demo 曲线 → 写入 `evidence_snapshot_json` + `promotion_rule_version`
3. LLM mock：显式断言 `status==="ok"`、白名单/证据绑定；`needs_review`（焙参/空响应/HTTP 503）
4. 快照：杯测修订 / 曲线再导入 stale；重算产生新快照且旧 id 不覆盖

说明：使用 `set -o pipefail` 并将完整 stdout/stderr 重定向到日志文件后再写入 exit 码文件；不以 `| tail` 作为唯一判定。

中间提交 `f7242ef` 曾因测试未窄化 `Result` 导致 typecheck/build 非 0；已在 `d873e2b` 修复，预修复日志副本保留于同目录 `*-pre-fix-f7242ef.log`。

未执行任何线上 migration；未 push / PR / 部署。

截图说明：随证据包附带的 1440/390 图为**页面生成预览**，非本轮全流程实操录像。
