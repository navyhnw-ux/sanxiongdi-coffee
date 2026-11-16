# R8.2：远程 migration 历史对齐方案（只读）

> **禁止**在未人工确认前对线上执行 `supabase db push` / `migration up` / 任何写 `schema_migrations` 的操作。  
> 本仓库脚本仅做**只读对比**与命令说明。

## 背景

远程 Supabase 曾将部分仓库单文件拆成多版本应用：

| 仓库权威文件 | 远程可能出现的别名 |
|--------------|-------------------|
| `20261115_rls_initplan_and_fk_indexes.sql` | `rls_initplan_and_fk_indexes_part1` … `_part3` |
| `20261115_studios_members.sql` | `studios_members_part1` … `_part4` |

R8.2 新增（**待用户确认后再 apply**）：

1. `20261116_r82_accept_studio_invite.sql`
2. `20261116_r82_inventory_rpc.sql`

## 只读检查步骤

### 1. 仓库侧（本地 / CI，无网络）

```bash
npm run check:migrations
```

校验权威清单、命名、远程拆分别名表、`docs/supabase-sync.md` 是否提及勿盲目 push。

### 2. 远程侧（人工只读 SQL，不写库）

在 Supabase SQL Editor 或 `psql`（**只 SELECT**）：

```sql
select version, name, inserted_at
from supabase_migrations.schema_migrations
order by inserted_at;
```

若使用 CLI 只读：

```bash
# 仅当本地已 link 且用户授权；本代理不执行
supabase migration list
```

### 3. 对比脚本（读取远程 JSON 快照文件，不连库）

将上一步查询结果存为 JSON 数组文件，例如：

```json
[
  { "version": "20261114", "name": "sprint1_inventory" },
  { "version": "20261115", "name": "rls_initplan_and_fk_indexes_part1" }
]
```

然后：

```bash
node scripts/check-remote-migration-align.mjs path/to/remote-schema-migrations.json
```

脚本输出：

- 仓库有、远程无（待 apply）
- 远程有、仓库无（漂移 / 拆分别名）
- 已知拆分别名是否已覆盖权威文件

**退出码**：`0` = 可解释一致或仅「待 apply 新文件」；`1` = 不可解释漂移。

## 对齐建议（需用户确认后执行）

1. 在远程 `schema_migrations` 中确认 part1–3 / part1–4 已等价于仓库单文件内容。
2. 若需标记等价：由用户在控制台手工 repair（本仓库不自动写）。
3. 再按顺序 apply：`r82_accept_studio_invite` → `r82_inventory_rpc`。
4. apply 后重新导出 JSON，再跑对比脚本应为干净。

## 相关文件

- `scripts/check-migration-drift.mjs` — 仓库权威清单
- `scripts/check-remote-migration-align.mjs` — 远程快照只读对比
- `docs/supabase-sync.md` — 环境与 migration 总表
