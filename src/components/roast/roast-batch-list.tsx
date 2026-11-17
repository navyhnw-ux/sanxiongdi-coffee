"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { RoastBatchStatus } from "@/domain/roast-batch";
import {
  ROAST_COLUMN_PREFS_KEY,
  ROAST_LIST_COLUMNS,
  defaultRoastListQuery,
  filterAndSortRoastRows,
  parseColumnPrefs,
  roastRowsToCsv,
  serializeColumnPrefs,
  type RoastListColumnId,
  type RoastListQuery,
  type RoastListRow,
  type RoastListSortKey,
} from "@/domain/efficiency";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MetricValue } from "@/components/ui/metric";
import { NativeSelect } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { formatTimeZh, formatWeightGrams } from "@/lib/format";
import { ROAST_STATUS_LABEL, roastStatusTone } from "@/lib/roast-labels";
import { canReadRecipeDetails, type StudioRole } from "@/lib/studio-roles";
import { useStudioAccess } from "@/lib/use-studio-access";
import { cn } from "@/lib/utils";

const STATUSES: Array<RoastBatchStatus | "all" | "incomplete"> = [
  "all",
  "incomplete",
  "draft",
  "ready",
  "roasting",
  "awaiting_review",
  "completed",
  "cancelled",
];

const STATUS_FILTER_LABEL: Record<(typeof STATUSES)[number], string> = {
  all: "全部状态",
  incomplete: "待补全 / 有缺口",
  draft: "草稿",
  ready: "就绪",
  roasting: "烘焙中",
  awaiting_review: "待补全",
  completed: "已完成",
  cancelled: "已取消",
};

function queryToSearch(query: RoastListQuery): string {
  const params = new URLSearchParams();
  if (query.keyword) params.set("q", query.keyword);
  if (query.status !== "all") params.set("status", query.status);
  if (query.machineId !== "all") params.set("machine", query.machineId);
  if (query.greenLotId !== "all") params.set("lot", query.greenLotId);
  if (query.recipe !== "all") params.set("recipe", query.recipe);
  if (query.dateFrom) params.set("from", query.dateFrom);
  if (query.dateTo) params.set("to", query.dateTo);
  if (query.sortKey !== "createdAt") params.set("sort", query.sortKey);
  if (query.sortDir !== "desc") params.set("dir", query.sortDir);
  const text = params.toString();
  return text ? `/production/roasts?${text}` : "/production/roasts";
}

function cell(row: RoastListRow, column: RoastListColumnId) {
  switch (column) {
    case "batchCode":
      return (
        <Link
          href={`/production/roasts/${row.id}`}
          className="font-medium tabular-nums text-foreground hover:underline"
        >
          {row.batchCode}
        </Link>
      );
    case "green":
      return row.greenSummary;
    case "recipe":
      return row.recipeLabel;
    case "machine":
      return row.machineName;
    case "operator":
      return row.operatorName;
    case "planned":
      return row.plannedInputGrams == null
        ? "—"
        : formatWeightGrams(row.plannedInputGrams);
    case "actual":
      return row.actualInputGrams == null ? (
        "—"
      ) : (
        <MetricValue className="text-sm">
          {formatWeightGrams(row.actualInputGrams)}
        </MetricValue>
      );
    case "drop":
      return row.dropOutputGrams == null
        ? "—"
        : formatWeightGrams(row.dropOutputGrams);
    case "loss":
      return row.lossPercent == null ? (
        <span className="text-text-tertiary">{row.lossNote ?? "—"}</span>
      ) : (
        <span className="tabular-nums">{row.lossPercent.toFixed(1)}%</span>
      );
    case "status":
      return (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge
            label={ROAST_STATUS_LABEL[row.status]}
            tone={roastStatusTone(row.status)}
          />
          {row.attention.length > 0 ? (
            <span className="text-xs text-status-warn">
              待补全：{row.attention.join("、")}
            </span>
          ) : null}
        </span>
      );
    case "time":
      return formatTimeZh(row.createdAt);
    default:
      return "—";
  }
}

export function RoastBatchList({
  rows,
  machines,
  lots,
  initialQuery,
}: {
  rows: RoastListRow[];
  machines: Array<{ id: string; name: string }>;
  lots: Array<{ id: string; label: string }>;
  initialQuery: RoastListQuery;
}) {
  const router = useRouter();
  const access = useStudioAccess();
  const [query, setQuery] = useState(initialQuery);
  const columnRaw = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("sx-roast-columns", onChange);
      return () => window.removeEventListener("sx-roast-columns", onChange);
    },
    () => window.localStorage.getItem(ROAST_COLUMN_PREFS_KEY) ?? "",
    () => "",
  );
  const columns = parseColumnPrefs(columnRaw || null);
  const [selected, setSelected] = useState<string[]>([]);
  const [recipeHidden, setRecipeHidden] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/studio/members");
        const json = await res.json();
        const role = json?.value?.studio?.role as StudioRole | undefined;
        if (!cancelled && role && !canReadRecipeDetails(role)) {
          setRecipeHidden(true);
        }
      } catch {
        // 离线时保持「未绑定」，不展示配比。
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleRows = useMemo(() => {
    const next = recipeHidden
      ? rows.map((row) => ({ ...row, recipeLabel: "只读不可见" }))
      : rows;
    return filterAndSortRoastRows(next, query);
  }, [rows, query, recipeHidden]);

  const shownColumns = ROAST_LIST_COLUMNS.filter((column) => {
    if (column.id === "recipe" && recipeHidden) return false;
    return columns[column.id];
  });

  function updateQuery(patch: Partial<RoastListQuery>) {
    const next = { ...query, ...patch };
    setQuery(next);
    router.replace(queryToSearch(next));
  }

  function toggleColumn(id: RoastListColumnId, checked: boolean) {
    const next = { ...columns, [id]: id === "batchCode" ? true : checked };
    window.localStorage.setItem(ROAST_COLUMN_PREFS_KEY, serializeColumnPrefs(next));
    window.dispatchEvent(new Event("sx-roast-columns"));
  }

  function toggleRow(id: string, checked: boolean) {
    setSelected((current) =>
      checked ? [...current, id] : current.filter((item) => item !== id),
    );
  }

  function exportCsv() {
    const csv = roastRowsToCsv(visibleRows, {
      ...columns,
      recipe: recipeHidden ? false : columns.recipe,
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "roast-batches.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const newest = rows.find((row) => row.status !== "cancelled") ?? rows[0];
  const single = selected.length === 1 ? selected[0] : null;
  const compareHref =
    selected.length >= 2
      ? `/production/compare?ids=${selected.map(encodeURIComponent).join(",")}`
      : null;

  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-4"
      data-testid="roast-list"
    >
      <Toolbar
        title="烘焙批次"
        description="复制只带计划用豆、机台、操作者和备注，不带出豆量、事件、领料结果或库存流水。配方列没有配比；台账未绑定配方。"
      >
        <Link
          href="/production/live"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
        >
          现场模式
        </Link>
        {access.canWrite ? (
          <Link
            href="/production/roasts/new"
            className={cn(
              buttonVariants({ size: "lg" }),
              "min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
            )}
          >
            新建烘焙
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className={cn(buttonVariants({ size: "lg" }), "min-h-11")}
          >
            新建烘焙
          </button>
        )}
      </Toolbar>

      <div className="grid gap-3 md:grid-cols-4">
        <Field label="关键字" htmlFor="roast-keyword" className="md:col-span-2">
          <Input
            id="roast-keyword"
            value={query.keyword}
            onChange={(event) => updateQuery({ keyword: event.target.value })}
            placeholder="批次号、生豆、机台、操作者"
            className="min-h-11"
          />
        </Field>
        <Field label="状态">
          <NativeSelect
            value={query.status}
            onChange={(event) =>
              updateQuery({
                status: event.target.value as RoastListQuery["status"],
              })
            }
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_FILTER_LABEL[status]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="排序">
          <NativeSelect
            value={`${query.sortKey}:${query.sortDir}`}
            onChange={(event) => {
              const [sortKey, sortDir] = event.target.value.split(":") as [
                RoastListSortKey,
                "asc" | "desc",
              ];
              updateQuery({ sortKey, sortDir });
            }}
          >
            <option value="createdAt:desc">时间新到旧</option>
            <option value="createdAt:asc">时间旧到新</option>
            <option value="batchCode:asc">批次号</option>
            <option value="loss:desc">失重率高到低</option>
            <option value="drop:desc">出豆量高到低</option>
            <option value="planned:desc">投豆量高到低</option>
          </NativeSelect>
        </Field>
        <Field label="开始日期">
          <Input
            type="date"
            value={query.dateFrom}
            onChange={(event) => updateQuery({ dateFrom: event.target.value })}
            className="min-h-11"
          />
        </Field>
        <Field label="结束日期">
          <Input
            type="date"
            value={query.dateTo}
            onChange={(event) => updateQuery({ dateTo: event.target.value })}
            className="min-h-11"
          />
        </Field>
        <Field label="生豆">
          <NativeSelect
            value={query.greenLotId}
            onChange={(event) => updateQuery({ greenLotId: event.target.value })}
          >
            <option value="all">全部生豆</option>
            {lots.map((lot) => (
              <option key={lot.id} value={lot.id}>
                {lot.label}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="机台">
          <NativeSelect
            value={query.machineId}
            onChange={(event) => updateQuery({ machineId: event.target.value })}
          >
            <option value="all">全部机台</option>
            {machines.map((machine) => (
              <option key={machine.id} value={machine.id}>
                {machine.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Field label="配方">
          <NativeSelect
            value={query.recipe}
            onChange={(event) =>
              updateQuery({ recipe: event.target.value as RoastListQuery["recipe"] })
            }
            disabled={recipeHidden}
          >
            <option value="all">全部</option>
            <option value="unbound">未绑定</option>
            <option value="bound">已绑定</option>
          </NativeSelect>
        </Field>
        <details className="mt-5">
          <summary className="min-h-11 cursor-pointer list-none rounded-lg border border-border px-3 py-2 text-sm">
            列
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-2 border border-border p-3">
            {ROAST_LIST_COLUMNS.map((column) => (
              <label key={column.id} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={column.id === "recipe" && recipeHidden ? false : columns[column.id]}
                  disabled={column.locked || (column.id === "recipe" && recipeHidden)}
                  onChange={(event) => toggleColumn(column.id, event.target.checked)}
                />
                {column.label}
              </label>
            ))}
          </div>
        </details>
        <button
          type="button"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-5 min-h-11")}
          onClick={() => {
            const cleared = defaultRoastListQuery();
            setQuery(cleared);
            router.replace("/production/roasts");
          }}
        >
          清除筛选
        </button>
        <button
          type="button"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-5 min-h-11")}
          onClick={exportCsv}
          disabled={visibleRows.length === 0}
        >
          导出当前结果
        </button>
        {compareHref ? (
          <Link
            href={compareHref}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-5 min-h-11")}
          >
            比较所选曲线
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-5 min-h-11")}
          >
            比较所选曲线
          </button>
        )}
        {access.canWrite && single ? (
          <Link
            href={`/production/roasts/new?copy=${single}`}
            className={cn(buttonVariants({ size: "lg" }), "mt-5 min-h-11")}
          >
            复制所选计划
          </Link>
        ) : null}
        {access.canWrite && !single && newest ? (
          <Link
            href={`/production/roasts/new?copy=${newest.id}`}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-5 min-h-11")}
          >
            复制最近一批计划
          </Link>
        ) : null}
      </div>

      <p className="text-xs text-text-secondary">
        已选 {selected.length} 条。曲线比较至少两条，打开现有叠加页；没有导入曲线的批次会在那里显示为空，不会生成模拟曲线。
        {recipeHidden ? " 只读角色不显示配方列。" : " 已绑定配方筛选项目前为空：批次没有配方字段。"}
      </p>

      {rows.length === 0 ? (
        <EmptyState
          title="尚无烘焙批次"
          description="先确保生豆已放行入库，再新建。新建草稿不扣库存。"
          action={
            <Link
              href="/production/roasts/new"
              className={cn(
                buttonVariants({ size: "lg" }),
                "mt-2 min-h-11 bg-primary text-text-on-primary hover:bg-primary-hover",
              )}
            >
              开始新建
            </Link>
          }
        />
      ) : visibleRows.length === 0 ? (
        <EmptyState
          title="没有符合筛选的批次"
          description="放宽关键字、日期或状态。这不是数据错误。"
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto border border-border md:block">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-bg-subtle text-left text-xs text-text-tertiary">
                <tr>
                  <th className="px-3 py-2.5 font-medium">选</th>
                  {shownColumns.map((column) => (
                    <th key={column.id} className="px-3 py-2.5 font-medium">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id} className="border-t border-border align-top hover:bg-bg-subtle/80">
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        className="size-4"
                        aria-label={`选择 ${row.batchCode}`}
                        checked={selected.includes(row.id)}
                        onChange={(event) => toggleRow(row.id, event.target.checked)}
                      />
                    </td>
                    {shownColumns.map((column) => (
                      <td key={column.id} className="px-3 py-3 align-top">
                        {cell(row, column.id)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-border border border-border md:hidden">
            {visibleRows.map((row) => (
              <li key={row.id} className="flex gap-3 px-3 py-3">
                <input
                  type="checkbox"
                  className="mt-3 size-5"
                  aria-label={`选择 ${row.batchCode}`}
                  checked={selected.includes(row.id)}
                  onChange={(event) => toggleRow(row.id, event.target.checked)}
                />
                <Link href={`/production/roasts/${row.id}`} className="min-h-11 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums">{row.batchCode}</span>
                    <StatusBadge
                      label={ROAST_STATUS_LABEL[row.status]}
                      tone={roastStatusTone(row.status)}
                    />
                  </span>
                  <span className="mt-1 block text-sm text-text-secondary">
                    {row.greenSummary} · {row.machineName}
                  </span>
                  <span className="mt-1 block text-xs tabular-nums text-text-tertiary">
                    投 {row.plannedInputGrams == null ? "—" : formatWeightGrams(row.plannedInputGrams)}
                    {" · "}
                    出 {row.dropOutputGrams == null ? "—" : formatWeightGrams(row.dropOutputGrams)}
                    {row.lossPercent == null ? "" : ` · 失重 ${row.lossPercent.toFixed(1)}%`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
