"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { GreenLotListItem, Location, RoasterMachine } from "@/domain/catalog";
import {
  LOCAL_ROAST_DRAFT_KEY,
  multiLineIssueRefusal,
  parseLocalRoastDraft,
  planRoastLines,
  serializeLocalRoastDraft,
  type CopySafeRoastDraft,
  type PlannedRoastLine,
} from "@/domain/efficiency";
import { useStudioAccess } from "@/lib/use-studio-access";
import { calculateAvailableQty } from "@/domain/inventory";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Toolbar } from "@/components/ui/toolbar";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";
import { formatWeightGrams } from "@/lib/format";
import { cn } from "@/lib/utils";

type LineDraft = {
  key: string;
  lotId: string;
  locationId: string;
  kg: string;
};

type SubmitMode = "draft" | "issue" | "start";

function newKey() {
  return Math.random().toString(36).slice(2, 10);
}

function kgToGrams(kg: string): number | null {
  const value = Number(kg);
  if (!Number.isFinite(value) || value <= 0) return null;
  const grams = Math.round(value * 1000);
  if (!Number.isInteger(grams) || grams <= 0) return null;
  return grams;
}

function stockOf(lot: GreenLotListItem | undefined, locationId: string) {
  const balance = lot?.balances.find((item) => item.locationId === locationId);
  if (!balance) {
    return { onHand: 0, released: 0, reserved: 0, available: 0, broken: false };
  }
  const available = calculateAvailableQty(balance.releasedQty, balance.reservedQty);
  if (!available.ok) {
    return {
      onHand: balance.onHandGrams,
      released: balance.releasedQty,
      reserved: balance.reservedQty,
      available: 0,
      broken: true,
    };
  }
  return {
    onHand: balance.onHandGrams,
    released: balance.releasedQty,
    reserved: balance.reservedQty,
    available: available.value,
    broken: false,
  };
}

export function NewRoastWizard({
  lots,
  locations,
  machines,
  prefill,
  copyNote,
  returnPathBase = "/production/roasts",
}: {
  lots: GreenLotListItem[];
  locations: Location[];
  machines: RoasterMachine[];
  prefill: CopySafeRoastDraft | null;
  copyNote: string | null;
  returnPathBase?: string;
}) {
  const router = useRouter();
  const access = useStudioAccess();
  const defaultLocation = locations.find((location) => location.isDefault) ?? locations[0];
  const [lines, setLines] = useState<LineDraft[]>(() => {
    if (prefill?.lines.length) {
      return prefill.lines.map((line) => ({
        key: newKey(),
        lotId: line.greenBeanLotId,
        locationId: line.locationId,
        kg: String(line.plannedGrams / 1000),
      }));
    }
    return [
      {
        key: newKey(),
        lotId: lots[0]?.id ?? "",
        locationId: defaultLocation?.id ?? "",
        kg: "5",
      },
    ];
  });
  const [machineId, setMachineId] = useState(
    prefill?.machineId ?? machines[0]?.id ?? "",
  );
  const [operatorName, setOperatorName] = useState(prefill?.operatorName ?? "");
  const [targetNotes, setTargetNotes] = useState(prefill?.targetNotes ?? "");
  const [advanced, setAdvanced] = useState(Boolean(prefill?.operatorName || prefill?.targetNotes));
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "creating" | "issuing" | "starting">("idle");
  const [batchId, setBatchId] = useState<string | null>(null);
  const [ackStock, setAckStock] = useState(false);
  const [submitBlocked, setSubmitBlocked] = useState(false);
  const [localNote, setLocalNote] = useState<string | null>(null);
  const storedRaw = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("sx-roast-draft", onChange);
      return () => window.removeEventListener("sx-roast-draft", onChange);
    },
    () => window.localStorage.getItem(LOCAL_ROAST_DRAFT_KEY) ?? "",
    () => "",
  );
  const storedDraft = useMemo(() => {
    if (!storedRaw) return null;
    try {
      return parseLocalRoastDraft(JSON.parse(storedRaw));
    } catch {
      return null;
    }
  }, [storedRaw]);
  const lock = useRef(false);
  const adoptedId = useRef<string | null>(null);

  const snapshots = useMemo(
    () =>
      lots.flatMap((lot) =>
        lot.balances.map((balance) => ({
          greenBeanLotId: lot.id,
          locationId: balance.locationId,
          onHandGrams: balance.onHandGrams,
          releasedQty: balance.releasedQty,
          reservedQty: balance.reservedQty,
        })),
      ),
    [lots],
  );

  const plannedLines = useMemo(() => {
    const next: PlannedRoastLine[] = [];
    for (const line of lines) {
      const grams = kgToGrams(line.kg);
      if (!line.lotId || !line.locationId || grams == null) return null;
      next.push({
        greenBeanLotId: line.lotId,
        locationId: line.locationId,
        plannedGrams: grams,
      });
    }
    return next;
  }, [lines]);

  const plan = plannedLines ? planRoastLines(plannedLines, snapshots) : null;
  const multiLineBlock = multiLineIssueRefusal(lines.length);
  const busy = phase !== "idle";
  const writesOff = !access.canWrite || submitBlocked;

  async function listBatchIds(): Promise<Set<string> | null> {
    try {
      const res = await fetch("/api/roast-batches");
      const json = await readJson(res);
      if (!res.ok || !json?.ok || !Array.isArray(json.value)) return null;
      return new Set(
        (json.value as Array<{ id: string }>).map((batch) => batch.id),
      );
    } catch {
      return null;
    }
  }

  function persistLocal(nextLines: PlannedRoastLine[]) {
    const draft = serializeLocalRoastDraft({
      version: 1,
      savedAt: new Date().toISOString(),
      operatorName,
      machineId,
      targetNotes,
      lines: nextLines,
    });
    window.localStorage.setItem(LOCAL_ROAST_DRAFT_KEY, draft);
    window.dispatchEvent(new Event("sx-roast-draft"));
    setLocalNote("已存到本机。这份暂存不创建批次，也不扣库存。");
  }

  function restoreLocal() {
    const raw = window.localStorage.getItem(LOCAL_ROAST_DRAFT_KEY);
    if (!raw) return;
    let parsed = null;
    try {
      parsed = parseLocalRoastDraft(JSON.parse(raw));
    } catch {
      parsed = null;
    }
    if (!parsed) {
      setError("本机暂存无法读取，或里面夹带了不能恢复的库存字段。");
      return;
    }
    setLines(
      parsed.lines.map((line) => ({
        key: newKey(),
        lotId: line.greenBeanLotId,
        locationId: line.locationId,
        kg: String(line.plannedGrams / 1000),
      })),
    );
    setMachineId(parsed.machineId);
    setOperatorName(parsed.operatorName);
    setTargetNotes(parsed.targetNotes);
    setAdvanced(true);
    setError(null);
    setLocalNote("已恢复本机暂存。库存没有变化。");
  }

  async function readJson(res: Response) {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  async function submit(mode: SubmitMode) {
    if (lock.current) return;
    if (!plannedLines || !plan || !plan.ok) {
      setError(plan && !plan.ok ? plan.error.message : "请把每一行的生豆、仓位和重量填完整。");
      return;
    }
    if ((mode === "issue" || mode === "start") && !ackStock) {
      setError("领料会扣已放行可用量。请先勾选确认。草稿本身不扣库存。");
      return;
    }
    if ((mode === "issue" || mode === "start") && multiLineBlock) {
      setError(multiLineBlock);
      return;
    }
    if (writesOff) return;
    lock.current = true;
    setError(null);
    persistLocal(plan.value.lines);
    const idsBefore = await listBatchIds();
    try {
      let id = batchId ?? adoptedId.current;
      if (!id) {
        setPhase("creating");
        const res = await fetch("/api/roast-batches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            machineId: machineId || null,
            operatorName: operatorName || null,
            plannedInputGrams: plan.value.plannedInputGrams,
            targetNotes: targetNotes || null,
            lines: plan.value.lines,
          }),
        });
        const json = await readJson(res);
        if (!res.ok || !json?.ok) {
          const idsAfter = await listBatchIds();
          if (!idsBefore || !idsAfter) {
            setSubmitBlocked(true);
            setError("创建结果不明。请打开批次列表核对，不要再次创建。");
            return;
          }
          const fresh = [...idsAfter].filter((item) => !idsBefore.has(item));
          if (fresh.length === 1) {
            adoptedId.current = fresh[0] ?? null;
            setBatchId(fresh[0] ?? null);
            setError("服务器已经有这条草稿，已接上，不会再创建一批。");
            return;
          }
          if (fresh.length > 1) {
            setSubmitBlocked(true);
            setError("列表里有多条新批次。请先打开列表核对，不要继续创建。");
            return;
          }
          setError(
            res.status >= 500
              ? explainHttpFailure(res.status, json?.error?.message)
              : explainDomainError(json?.error?.code, json?.error?.message),
          );
          return;
        }
        id = json.value.batch.id as string;
        adoptedId.current = id;
        setBatchId(id);
        if (mode === "draft") {
          window.localStorage.removeItem(LOCAL_ROAST_DRAFT_KEY);
          router.push(`${returnPathBase}/${id}`);
          return;
        }
      }
      if (mode === "draft") {
        router.push(`${returnPathBase}/${id}`);
        return;
      }
      setPhase("issuing");
      const issueRes = await fetch(`/api/roast-batches/${id}/issue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey: `quick-issue-${id}` }),
      });
      const issueJson = await readJson(issueRes);
      if (!issueRes.ok || !issueJson?.ok) {
        let reconciled = false;
        try {
          const detailRes = await fetch(`/api/roast-batches/${id}`);
          const detailJson = await readJson(detailRes);
          reconciled = Boolean(detailRes.ok && detailJson?.ok);
          if (reconciled && detailJson.value?.batch?.status !== "draft") {
            window.localStorage.removeItem(LOCAL_ROAST_DRAFT_KEY);
            window.dispatchEvent(new Event("sx-roast-draft"));
            router.push(`${returnPathBase}/${id}`);
            return;
          }
        } catch {
          reconciled = false;
        }
        if (!reconciled) {
          setSubmitBlocked(true);
          setError("领料结果不明。请刷新该批次后再看，不要连点。同一领料键在已成功时不会再扣一次，但现在无法确认。");
          return;
        }
        setError(
          issueRes.status >= 500
            ? explainHttpFailure(issueRes.status, issueJson?.error?.message)
            : explainDomainError(issueJson?.error?.code, issueJson?.error?.message),
        );
        return;
      }
      if (mode === "issue") {
        window.localStorage.removeItem(LOCAL_ROAST_DRAFT_KEY);
        router.push(`${returnPathBase}/${id}`);
        return;
      }
      setPhase("starting");
      const startRes = await fetch(`/api/roast-batches/${id}/start`, { method: "POST" });
      const startJson = await readJson(startRes);
      if (!startRes.ok || !startJson?.ok) {
        setError(
          startRes.status >= 500
            ? explainHttpFailure(startRes.status, startJson?.error?.message)
            : explainDomainError(startJson?.error?.code, startJson?.error?.message),
        );
        return;
      }
      window.localStorage.removeItem(LOCAL_ROAST_DRAFT_KEY);
      router.push(`${returnPathBase}/${id}`);
    } catch {
      const idsAfter = await listBatchIds();
      if (!idsBefore || !idsAfter) {
        setSubmitBlocked(true);
        setError("网络中断，无法核对批次列表。本机暂存还在。请刷新列表，不要再次创建或领料。");
      } else {
        const fresh = [...idsAfter].filter((item) => !idsBefore.has(item));
        if (fresh.length === 1 && !(batchId ?? adoptedId.current)) {
          adoptedId.current = fresh[0] ?? null;
          setBatchId(fresh[0] ?? null);
          setError("网络中断。列表里已有新建草稿，已接上，不会再创建一批。");
        } else {
          setSubmitBlocked(true);
          setError("网络中断。本机暂存还在。请刷新后从批次列表继续，不要连点创建。");
        }
      }
    } finally {
      lock.current = false;
      setPhase("idle");
    }
  }

  if (lots.length === 0 || locations.length === 0) {
    return (
      <EmptyState
        title="还不能新建烘焙"
        description="需要至少一个生豆批次和一个仓位。请先做采购入库并放行。本页不会凭空造库存。"
        action={
          <Link
            href="/inventory/receipts/new"
            className={cn(buttonVariants({ size: "lg" }), "mt-2 min-h-11")}
          >
            去采购入库
          </Link>
        }
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4" data-testid="roast-quick">
      <Toolbar
        title="新建烘焙"
        description="一页写完计划。保存到本机或创建草稿都不扣库存。确认领料才扣已放行可用量，库存不足会被拒绝。"
      >
        <Link
          href={returnPathBase}
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
        >
          返回列表
        </Link>
      </Toolbar>

      {copyNote ? (
        <FormAlert tone="info" title="复制计划">
          {copyNote}
        </FormAlert>
      ) : null}
      {localNote ? (
        <FormAlert tone="info" title="本机暂存">
          {localNote}
        </FormAlert>
      ) : null}
      {error ? (
        <FormAlert tone="danger" title="还不能提交">
          {error}
        </FormAlert>
      ) : null}
      {storedDraft ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="min-h-11" type="button" onClick={restoreLocal}>
            恢复本机暂存
          </Button>
          <button
            type="button"
            className="min-h-11 px-2 text-sm text-text-secondary underline"
            onClick={() => {
              window.localStorage.removeItem(LOCAL_ROAST_DRAFT_KEY);
              window.dispatchEvent(new Event("sx-roast-draft"));
            }}
          >
            丢弃本机暂存
          </button>
        </div>
      ) : null}

      <p className="text-sm text-text-secondary">
        不创建预留单据。可用 = 已放行 − 已预留。多行领料走现有同一事务；本页不补新的库存核心。
      </p>

      <div className="flex flex-col gap-3">
        {lines.map((line, index) => {
          const lot = lots.find((item) => item.id === line.lotId);
          const stock = stockOf(lot, line.locationId);
          return (
            <div key={line.key} className="grid gap-3 border border-border p-3 md:grid-cols-3">
              <Field label={`生豆 ${index + 1}`}>
                <NativeSelect
                  value={line.lotId}
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item) =>
                        item.key === line.key ? { ...item, lotId: event.target.value } : item,
                      ),
                    )
                  }
                >
                  {lots.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.profileName} · {item.supplierLotCode}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="仓位">
                <NativeSelect
                  value={line.locationId}
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item) =>
                        item.key === line.key
                          ? { ...item, locationId: event.target.value }
                          : item,
                      ),
                    )
                  }
                >
                  {locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="计划（kg）" htmlFor={`plan-kg-${line.key}`}>
                <Input
                  id={`plan-kg-${line.key}`}
                  inputMode="decimal"
                  value={line.kg}
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item) =>
                        item.key === line.key ? { ...item, kg: event.target.value } : item,
                      ),
                    )
                  }
                  className="min-h-11 tabular-nums"
                />
              </Field>
              <p className="text-xs tabular-nums text-text-secondary md:col-span-3">
                在手 {formatWeightGrams(stock.onHand)} · 已放行 {formatWeightGrams(stock.released)} · 已预留{" "}
                {formatWeightGrams(stock.reserved)} · 可用{" "}
                {stock.broken ? "无法计算" : formatWeightGrams(stock.available)}
              </p>
              {lines.length > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 md:col-span-3"
                  onClick={() =>
                    setLines((current) => current.filter((item) => item.key !== line.key))
                  }
                >
                  移除此行
                </Button>
              ) : null}
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          className="min-h-11 w-fit"
          onClick={() =>
            setLines((current) => [
              ...current,
              {
                key: newKey(),
                lotId: lots[0]?.id ?? "",
                locationId: defaultLocation?.id ?? "",
                kg: "",
              },
            ])
          }
        >
          再加一行生豆
        </Button>
      </div>

      {multiLineBlock ? (
        <FormAlert tone="warning" title="多行领料已停用">
          {multiLineBlock}
        </FormAlert>
      ) : null}
      {!access.canWrite ? (
        <FormAlert tone="info" title="只读">
          当前角色不能创建、领料或开始烘焙。本地接口本身仍不校验角色，云端权限这次没有验证。
        </FormAlert>
      ) : null}

      {plan && !plan.ok ? (
        <FormAlert tone="danger" title="库存或计划不合格">
          {plan.error.message}
        </FormAlert>
      ) : plan && plan.ok ? (
        <p className="text-sm tabular-nums text-foreground">
          计划合计 {formatWeightGrams(plan.value.plannedInputGrams)}。创建草稿不会扣这批可用量。
        </p>
      ) : (
        <p className="text-sm text-status-warn">每一行都需要大于 0 的计划重量。</p>
      )}

      <details
        className="border border-border p-3"
        open={advanced}
        onToggle={(event) => setAdvanced((event.target as HTMLDetailsElement).open)}
      >
        <summary className="min-h-11 cursor-pointer text-sm font-medium">机台与备注</summary>
        <div className="mt-3 grid gap-3">
          <Field label="机台">
            <NativeSelect
              value={machineId}
              onChange={(event) => setMachineId(event.target.value)}
            >
              {machines.map((machine) => (
                <option key={machine.id} value={machine.id}>
                  {machine.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="操作者">
            <Input
              value={operatorName}
              onChange={(event) => setOperatorName(event.target.value)}
              className="min-h-11"
            />
          </Field>
          <Field label="备注">
            <Input
              value={targetNotes}
              onChange={(event) => setTargetNotes(event.target.value)}
              className="min-h-11"
            />
          </Field>
        </div>
      </details>

      <label className="flex min-h-11 items-start gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          className="mt-1 size-4"
          checked={ackStock}
          onChange={(event) => setAckStock(event.target.checked)}
        />
        <span>我了解：确认领料会扣已放行可用库存，不会自动预留；库存不足时整单拒绝。</span>
      </label>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy || !plan?.ok}
          onClick={() => {
            if (!plan?.ok) {
              setError("请先填好可暂存的计划行。");
              return;
            }
            persistLocal(plan.value.lines);
          }}
        >
          保存到本机
        </Button>
        <Button
          type="button"
          className="min-h-11"
          disabled={busy || !plan?.ok || writesOff}
          onClick={() => void submit("draft")}
        >
          {phase === "creating" ? <Loader2 className="animate-spin" /> : null}
          创建台账草稿
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy || !plan?.ok || !ackStock || writesOff || Boolean(multiLineBlock)}
          onClick={() => void submit("issue")}
        >
          {phase === "issuing" ? <Loader2 className="animate-spin" /> : null}
          创建并确认领料
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy || !plan?.ok || !ackStock || writesOff || Boolean(multiLineBlock)}
          onClick={() => void submit("start")}
        >
          {phase === "starting" ? <Loader2 className="animate-spin" /> : null}
          领料并开始
        </Button>
      </div>
      {batchId ? (
        <p className="text-sm text-text-secondary">
          草稿已建立。再次领料会使用同一幂等键，不会把已成功的领料扣第二次。
        </p>
      ) : null}
    </div>
  );
}
