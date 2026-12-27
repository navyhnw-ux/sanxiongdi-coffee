import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useDidHide, useDidShow, usePullDownRefresh } from "@tarojs/taro";
import { useRef, useState } from "react";
import {
  clearStaffSession, getStaffSession, listStaffWorkspaces, loginStaff, logoutStaff,
  staffGet, staffPost, StaffApiError,
  type Workspace, type StaffContext, type StaffResponse, type GreenLot,
  type RoastedStock, type RecipeSummary, type RecipeVersion, type RecipePlan, type Receipt,
} from "../../services/staff-api";
import { staffRoleLabels, qualityLabels, modeLabels, versionLabels, weight, matchesSearch, parseGrams } from "../../domain/staff-view";
import "./index.css";

type Tab = "green" | "roasted" | "recipes" | "receipts";
type Data = { tab: "green"; list: GreenLot[] } | { tab: "roasted"; stock: RoastedStock }
  | { tab: "recipes"; list: RecipeSummary[] } | { tab: "receipts"; list: Receipt[] };
const tabs: Array<[Tab, string]> = [["green", "生豆"], ["roasted", "熟豆"], ["recipes", "配方"], ["receipts", "入库单"]];
const quality = (status: string) => qualityLabels[status] ?? status;
const date = (value: string | null) => value?.slice(0,10) ?? "未记录";
const web = () => Taro.setClipboardData({ data: "https://app.tbcoffeeos.com" });

function Empty({ text }: { text: string }) {
  return <View className="os-empty"><Text>{text}</Text></View>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View className="os-metric"><Text className="os-sub">{label}</Text><Text className="os-value">{value}</Text></View>;
}

export default function WorkspacePage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [account, setAccount] = useState(getStaffSession()?.email ?? "");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [studio, setStudio] = useState<Workspace | null>(null);
  const [context, setContext] = useState<StaffContext | null>(null);
  const [tab, setTab] = useState<Tab>("green");
  const [data, setData] = useState<Data | null>(null);
  const [version, setVersion] = useState<RecipeVersion | null>(null);
  const [plan, setPlan] = useState<RecipePlan | null>(null);
  const [grams, setGrams] = useState("");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState("");
  const [roastedType, setRoastedType] = useState<"roasted" | "finished">("roasted");
  const [limit, setLimit] = useState(50);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const serial = useRef(0);
  const action = useRef(false);
  const selected = useRef<Workspace | null>(null);
  const selectedTab = useRef<Tab>("green");

  function clearDetails() {
    setData(null);
    setVersion(null);
    setPlan(null);
    setGrams("");
    setExpanded("");
    setSearch("");
    setLimit(50);
  }
  function resetWorkspace() {
    serial.current++;
    selected.current = null;
    selectedTab.current = "green";
    setStudio(null); setContext(null); setTab("green");
    clearDetails();
  }
  function handleError(cause: unknown, requestSerial?: number) {
    if (requestSerial !== undefined && requestSerial !== serial.current) return;
    if (!getStaffSession()) {
      setAccount(""); setWorkspaces([]); resetWorkspace();
    }
    setError(cause instanceof Error ? cause.message : "操作失败，请重试。");
  }

  async function loadWorkspaces() {
    const id = ++serial.current;
    setLoading(true); setError("");
    try {
      const accountSession = getStaffSession();
      if (!accountSession) { setAccount(""); setWorkspaces([]); resetWorkspace(); setLoading(false); return; }
      const list = await listStaffWorkspaces();
      if (id !== serial.current) return;
      setAccount(getStaffSession()?.email ?? "");
      setWorkspaces(list);
      // Always require an explicit selection; no first-row/default inference.
    } catch (cause) { handleError(cause, id); }
    finally { if (id === serial.current) setLoading(false); }
  }

  async function loadTab(workspace: Workspace, next: Tab) {
    const id = ++serial.current;
    setLoading(true); setError(""); setMessage(""); clearDetails(); setContext(null);
    selectedTab.current = next; setTab(next);
    try {
      const live = await staffGet<StaffContext>("context", workspace.id);
      if (id !== serial.current) return;
      if (live.studioId !== workspace.id) throw new Error("工作室上下文不一致，请重新选择。");
      setContext(live);
      const target = next === "recipes" && !live.canReadRecipes ? "green" : next;
      selectedTab.current = target; setTab(target);
      let value: Data;
      let verified: StaffContext;
      if (target === "green") {
        const response = await staffGet<StaffResponse<GreenLot[]>>(target, workspace.id);
        value = { tab: target, list: response.items }; verified = response.context;
      } else if (target === "roasted") {
        const response = await staffGet<StaffResponse<RoastedStock>>(target, workspace.id);
        value = { tab: target, stock: response.items }; verified = response.context;
      } else if (target === "recipes") {
        const response = await staffGet<StaffResponse<RecipeSummary[]>>(target, workspace.id);
        value = { tab: target, list: response.items }; verified = response.context;
      } else {
        const response = await staffGet<StaffResponse<Receipt[]>>(target, workspace.id);
        value = { tab: target, list: response.items }; verified = response.context;
      }
      if (id !== serial.current) return;
      if (verified.studioId !== workspace.id) throw new Error("工作室已切换，请重新选择。");
      setContext(verified); setData(value);
    } catch (cause) {
      if (id !== serial.current) return;
      clearDetails(); setContext(null);
      handleError(cause, id);
    } finally { if (id === serial.current) setLoading(false); }
  }

  async function selectWorkspace(workspace: Workspace) {
    selected.current = workspace; setStudio(workspace);
    await loadTab(workspace, "green");
  }

  async function refresh() {
    if (action.current) return;
    const active = selected.current;
    if (active) await loadTab(active, selectedTab.current);
    else await loadWorkspaces();
  }

  useDidShow(() => { void refresh(); });
  useDidHide(() => {
    serial.current++;
    clearDetails(); setContext(null); setLoading(false); setPassword("");
  });
  usePullDownRefresh(() => { void refresh().finally(() => Taro.stopPullDownRefresh()); });

  async function signIn() {
    if (action.current || !email.trim() || !password) return;
    action.current = true; setBusy(true); setError("");
    const id = ++serial.current;
    try {
      const value = await loginStaff(email.trim(), password);
      if (id !== serial.current) { clearStaffSession(); return; }
      setAccount(value.email);
      setPassword("");
      resetWorkspace();
      await loadWorkspaces();
    } catch (cause) { handleError(cause, id); }
    finally { setPassword(""); action.current = false; setBusy(false); }
  }

  async function signOut() {
    if (action.current) return;
    action.current = true; setBusy(true); setError("");
    resetWorkspace();
    try { await logoutStaff(); }
    catch { setMessage("已退出本机员工账号，云端会话撤销暂未确认。"); }
    finally {
      setAccount(""); setEmail(""); setPassword(""); setWorkspaces([]);
      setLoading(false); setBusy(false); action.current = false;
    }
  }

  async function openVersion(versionId: string) {
    const active = selected.current;
    if (!active || !context?.canReadRecipes || action.current) return;
    const id = ++serial.current;
    setLoading(true); setError(""); setVersion(null); setPlan(null); setGrams("");
    try {
      const result = await staffGet<StaffResponse<RecipeVersion>>("version", active.id, versionId);
      if (id !== serial.current) return;
      if (result.context.studioId !== active.id || !result.context.canReadRecipes) throw new Error("配方权限已失效，请重新选择工作室。");
      setContext(result.context); setVersion(result.items); setGrams(String(result.items.baseWeight));
    } catch (cause) {
      if (id === serial.current && cause instanceof StaffApiError && cause.status === 403) {
        clearDetails(); setContext(null);
      }
      handleError(cause, id);
    } finally { if (id === serial.current) setLoading(false); }
  }

  async function calculate() {
    const active = selected.current;
    const currentVersion = version;
    const total = parseGrams(grams);
    if (!active || !currentVersion || action.current) return;
    if (!total) { setError("请输入有效的整数克数。"); return; }
    action.current = true; setBusy(true); setError(""); setPlan(null);
    const id = serial.current;
    try {
      const result = await staffPost<RecipePlan>({ action: "plan", studioId: active.id, versionId: currentVersion.id, grams: total });
      if (id === serial.current && result.versionId === currentVersion.id) setPlan(result);
    } catch (cause) {
      if (id === serial.current && cause instanceof StaffApiError && cause.status === 403) { clearDetails(); setContext(null); }
      handleError(cause, id);
    } finally { action.current = false; setBusy(false); }
  }

  async function postReceipt(receipt: Receipt) {
    const active = selected.current;
    if (!active || !context?.canWrite || !receipt.lines.length || action.current) return;
    action.current = true; setBusy(true); setError("");
    const id = serial.current;
    try {
      const confirm = await Taro.showModal({
        title: "确认生豆入库",
        content: `${active.name} · ${receipt.lines.length} 项 · ${weight(receipt.lines.reduce((sum, line) => sum + line.grams, 0))}。过账后写入库存流水，不可直接修改。`,
        confirmText: "确认过账", cancelText: "取消",
      });
      if (!confirm.confirm || id !== serial.current) return;
      const result = await staffPost<{ documentId: string; posted: boolean }>({ action: "postReceipt", studioId: active.id, documentId: receipt.id });
      if (id !== serial.current) return;
      if (!result.posted || result.documentId !== receipt.id) throw new Error("过账结果未确认，请刷新核对。");
      await loadTab(active, "receipts");
      if (selected.current?.id === active.id) setMessage("入库已过账，生豆台账已更新。");
    } catch (cause) {
      handleError(cause, id);
      if (id === serial.current) setMessage("如过账请求中断，请刷新单据核对，勿重复创建入库单。");
    } finally { action.current = false; setBusy(false); }
  }

  function updateSearch(value: string) {
    setSearch(value); setLimit(50); setExpanded("");
  }

  function showMore(count: number) {
    return count > limit ? <Button className="os-secondary" onClick={() => setLimit(limit + 50)}>显示更多（{Math.min(limit, count)}/{count}）</Button> : null;
  }

  const errorBlock = error ? <View className="os-error"><Text>{error}</Text>{account && !busy ? <Button className="os-link" onClick={() => void refresh()}>重试</Button> : null}</View> : null;
  const messageBlock = message ? <View className="os-message"><Text>{message}</Text></View> : null;

  if (!account) return (
    <View className="os-page">
      <Text className="os-title">经营工作台</Text>
      <Text className="os-sub">使用已验证的 Coffee OS 工作室账号登录。与顾客微信账号独立。</Text>
      {errorBlock}{messageBlock}
      <View className="os-card">
        <Text className="os-label">邮箱</Text>
        <Input className="os-input" value={email} placeholder="工作室账号邮箱" onInput={e => setEmail(e.detail.value)} />
        <Text className="os-label">密码</Text>
        <Input className="os-input" password value={password} placeholder="请输入密码" onInput={e => setPassword(e.detail.value)} />
        <Button className="os-primary" disabled={busy || !email.trim() || !password} loading={busy} onClick={() => void signIn()}>登录</Button>
        <Text className="os-sub">注册、邮箱验证、接受邀请及找回密码在 Web OS 完成。</Text>
        <Button className="os-secondary" onClick={() => void web()}>复制 Web OS 地址</Button>
      </View>
    </View>
  );

  if (!studio) return (
    <View className="os-page">
      <Text className="os-title">选择工作室</Text>
      <Text className="os-sub">{account}</Text>
      {errorBlock}{messageBlock}
      {loading ? <Empty text="正在同步工作室…" /> : workspaces.length ? workspaces.map(workspace => (
        <View className="os-card os-switch" key={workspace.id} onClick={() => { if (!busy && !loading) void selectWorkspace(workspace); }}>
          <View><Text className="os-heading">{workspace.name}</Text><Text className="os-sub">{staffRoleLabels[workspace.role]}</Text></View><Text>进入 ›</Text>
        </View>
      )) : <Empty text="暂无有效工作室。请先在 Web OS 接受邀请或完成入驻。" />}
      <Button className="os-secondary" disabled={busy || loading} onClick={() => void refresh()}>刷新工作室</Button>
      <Button className="os-secondary" onClick={() => void web()}>复制 Web OS 地址</Button>
      <Button className="os-link" disabled={busy} onClick={() => void signOut()}>退出员工账号</Button>
    </View>
  );

  return (
    <View className="os-page">
      <View className="os-head">
        <View className="os-grow">
          <Text className="os-title">{context?.name ?? studio.name}</Text>
          <Text className="os-sub">{context ? `${staffRoleLabels[context.role]} · ${context.canWrite ? "可经营操作" : "只读或套餐受限"}` : "正在确认权限"}</Text>
        </View>
        <Button className="os-small" disabled={busy} onClick={() => { resetWorkspace(); void loadWorkspaces(); }}>切换</Button>
      </View>
      <View className="os-tabs">
        {tabs.filter(([key]) => key !== "recipes" || context?.canReadRecipes).map(([key, label]) => (
          <View className={`os-tab ${key === tab ? "os-selected" : ""}`} key={key}
            onClick={() => { if (!busy && key !== tab && selected.current) void loadTab(selected.current, key); }}><Text>{label}</Text></View>
        ))}
      </View>
      <View className="os-head os-tools">
        <Text className="os-sub">{loading ? "同步中…" : data ? "当前云端数据" : "尚未同步"}</Text>
        <Button className="os-small" disabled={loading || busy} onClick={() => void refresh()}>刷新</Button>
      </View>
      {errorBlock}{messageBlock}
      {loading && !data ? <Empty text="正在读取工作室台账…" /> : null}
      {data && (data.tab === "green" || data.tab === "roasted" || data.tab === "recipes") && !version
        ? <Input className="os-input" value={search} placeholder="搜索名称、批次或产地" onInput={e => updateSearch(e.detail.value)} /> : null}

      {data?.tab === "green" ? (() => {
        const filtered = data.list.filter(lot => matchesSearch(search, lot.name, lot.code, lot.origin, lot.supplier, lot.process));
        return <View>
          <View className="os-summary">
            <Metric label="在库生豆" value={weight(data.list.reduce((sum, lot) => sum + lot.onHand, 0))} />
            <Metric label="可用生豆" value={weight(data.list.reduce((sum, lot) => sum + lot.available, 0))} />
          </View>
          {!filtered.length ? <Empty text={search ? "未找到匹配批次。" : "暂无生豆批次，请在 Web OS 创建批次与入库单。"} /> : filtered.slice(0, limit).map(lot => (
            <View className="os-card" key={lot.id}>
              <View className="os-head" onClick={() => setExpanded(expanded === lot.id ? "" : lot.id)}>
                <View className="os-grow"><Text className="os-heading">{lot.name}</Text><Text className="os-sub">{lot.code} · {lot.origin || "产地未填"}</Text></View>
                <Text className="os-amount">{weight(lot.available)}</Text>
              </View>
              <View className="os-stockline"><Text>在库 {weight(lot.onHand)}</Text><Text>待检 {weight(lot.pending)}</Text><Text>预留 {weight(lot.reserved)}</Text></View>
              {expanded === lot.id ? <View className="os-detail">
                <Text className="os-sub">供应商：{lot.supplier ?? "未填"} · 入库日：{date(lot.receivedDate)}</Text>
                <Text className="os-sub">处理法：{lot.process ?? "未填"} · 品种：{lot.variety ?? "未填"}</Text>
                <Text className="os-sub">隔离 {weight(lot.quarantined)} · 不合格 {weight(lot.rejected)}</Text>
                {lot.locations.map((location,i) => <View className="os-row" key={`${location.location}-${i}`}><Text>{location.location}</Text><Text>可用 {weight(location.available)} / 在库 {weight(location.onHand)}</Text></View>)}
              </View> : null}
            </View>
          ))}
          {showMore(filtered.length)}
        </View>;
      })() : null}

      {data?.tab === "roasted" ? <View>
        <View className="os-summary">
          <Metric label="散装熟豆在库" value={weight(data.stock.roasted.reduce((sum, lot) => sum + lot.onHand, 0))} />
          <Metric label="成品可用" value={`${data.stock.finished.reduce((sum, lot) => sum + lot.available, 0)} 袋`} />
        </View>
        <View className="os-tabs"><View className={`os-tab ${roastedType === "roasted" ? "os-selected" : ""}`} onClick={() => {setRoastedType("roasted"); setLimit(50);}}>散装熟豆</View><View className={`os-tab ${roastedType === "finished" ? "os-selected" : ""}`} onClick={() => {setRoastedType("finished"); setLimit(50);}}>包装成品</View></View>
        {roastedType === "roasted" ? (() => {
          const list = data.stock.roasted.filter(lot => matchesSearch(search, lot.code, lot.batch, quality(lot.status)));
          return <View>{list.length ? list.slice(0,limit).map(lot => (
            <View className="os-card" key={lot.id}><View className="os-head"><View className="os-grow"><Text className="os-heading">{lot.code}</Text><Text className="os-sub">炉次 {lot.batch ?? "未关联"} · {date(lot.createdAt)}</Text></View><Text className="os-amount">{weight(lot.onHand)}</Text></View><Text className="os-status">{quality(lot.status)}</Text></View>
          )) : <Empty text="暂无匹配熟豆批次。" />}{showMore(list.length)}</View>;
        })() : (() => {
          const list = data.stock.finished.filter(lot => matchesSearch(search, lot.name, lot.code, quality(lot.status)));
          return <View>{list.length ? list.slice(0,limit).map(lot => (
            <View className="os-card" key={lot.id}><View className="os-head"><View className="os-grow"><Text className="os-heading">{lot.name}{lot.demo ? "（示例）" : ""}</Text><Text className="os-sub">{lot.code} · {lot.netWeight ? weight(lot.netWeight) : "规格未填"} · {date(lot.createdAt)}</Text></View><Text className="os-amount">{lot.available} 袋</Text></View>
              <View className="os-stockline"><Text>在库 {lot.onHand}</Text><Text>预留 {lot.reserved}</Text><Text>待检 {lot.pending}</Text></View><Text className="os-status">{quality(lot.status)} · 隔离 {lot.quarantined} · 不合格 {lot.rejected}</Text></View>
          )) : <Empty text="暂无匹配包装成品。" />}{showMore(list.length)}</View>;
        })()}
      </View> : null}

      {data?.tab === "recipes" && context?.canReadRecipes ? version ? (
        <View className="os-card">
          <Button className="os-link" disabled={busy} onClick={() => {serial.current++; setVersion(null); setPlan(null);setError("");setLoading(false);}}>返回配方列表</Button>
          <Text className="os-heading">{version.name}{version.demo ? "（示例）" : ""}</Text><Text className="os-sub">{modeLabels[version.mode] ?? version.mode} · {version.label} · {versionLabels[version.status] ?? version.status}</Text>
          {version.ingredients.length ? version.ingredients.map(item => <View className="os-row" key={item.id}><Text>{item.name}</Text><Text>{(item.ratioBps/100).toFixed(2)}%</Text></View>) : <Empty text="此版本暂无配料明细。" />}
          {version.status === "published" && version.mode !== "packaging_bom" && version.ingredients.length ? <View>
            <Text className="os-label">目标投入重量（克）</Text>
            <Input className="os-input" type="number" value={grams} onInput={e => {setGrams(e.detail.value);setPlan(null);}} />
            <Button className="os-primary" disabled={busy || !parseGrams(grams)} loading={busy} onClick={() => void calculate()}>计算配料用量</Button>
            {plan ? <View className="os-detail"><Text className="os-heading">{plan.basis} · {weight(plan.grams)}</Text>{plan.lines.map(line => <View className="os-row" key={line.lineNo}><Text>{line.name}</Text><Text>{line.plannedGrams} g</Text></View>)}<Text className="os-sub">仅称量计划，不扣减库存。</Text></View> : null}
          </View> : <Text className="os-sub">未发布或包装配方请在 Web OS 管理。</Text>}
        </View>
      ) : (() => {
        const list = data.list.filter(item => matchesSearch(search, item.name, item.code, modeLabels[item.mode]));
        return <View>{list.length ? list.slice(0,limit).map(recipe => (
          <View className="os-card" key={recipe.id}>
            <Text className="os-heading">{recipe.name}{recipe.demo ? "（示例）" : ""}</Text><Text className="os-sub">{recipe.code} · {modeLabels[recipe.mode] ?? recipe.mode}</Text>
            {recipe.versions.length ? recipe.versions.map(v => <View className="os-row" key={v.id} onClick={() => {if(!loading && !busy) void openVersion(v.id);}}><Text>{v.label} · {versionLabels[v.status] ?? v.status}</Text><Text>{weight(v.baseWeight)} ›</Text></View>) : <Text className="os-sub">暂无版本。</Text>}
          </View>
        )) : <Empty text="暂无匹配配方。" />}{showMore(list.length)}</View>;
      })() : null}

      {data?.tab === "receipts" ? <View>
        <Text className="os-sub">审核已有入库草稿并确认过账；新建批次、修改和冲销在 Web OS 完成。</Text>
        {data.list.length ? data.list.slice(0,limit).map(receipt => (
          <View className="os-card" key={receipt.id}>
            <Text className="os-heading">{date(receipt.createdAt)} · 待过账</Text><Text className="os-sub">{receipt.notes ?? "生豆入库单"} · {receipt.id.slice(0,8)}</Text>
            {receipt.lines.length ? receipt.lines.map((line,i) => <View className="os-row" key={i}><View className="os-grow"><Text>{line.lot}</Text><Text className="os-sub">{line.location} · {quality(line.quality)}</Text></View><Text>{weight(line.grams)}</Text></View>) : <Text className="os-sub">单据无明细，需在 Web 检查。</Text>}
            <Button className="os-primary" disabled={busy || !context?.canWrite || !receipt.lines.length} loading={busy} onClick={() => void postReceipt(receipt)}>确认过账</Button>
          </View>
        )) : <Empty text="暂无待过账入库单。" />}
        {showMore(data.list.length)}
      </View> : null}
      <View className="os-footer"><Button className="os-link" onClick={() => void web()}>复制完整 Web OS 地址</Button><Button className="os-link" disabled={busy} onClick={() => void signOut()}>退出员工账号</Button></View>
    </View>
  );
}
