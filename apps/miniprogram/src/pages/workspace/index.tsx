import { Button, Input, Picker, Text, View } from "@tarojs/components";
import Taro, { useDidHide, useDidShow, usePullDownRefresh } from "@tarojs/taro";
import { useRef, useState, useEffect } from "react";
import {
  clearStaffSession, getStaffSession, listStaffWorkspaces, loginStaff, logoutStaff, registerStaff, resendStaffVerification, verifyStaffEmail, recoverStaffPassword, listStaffApplications,
  staffGet, staffPost, StaffApiError, staffSummary, staffWechat, sendWechatOtp, verifyWechatOtp,
  type Workspace, type StaffContext, type StaffResponse, type GreenLot,
  type RoastedStock, type RecipeSummary, type RecipeVersion, type RecipePlan, type Receipt, type ReceiptOptions, type RoastTask, type StudioApplication, type ProductionWorkspace,
} from "../../services/staff-api";
import { stockQueues, stockQueue, type StockQueue, staffRoleLabels, qualityLabels, modeLabels, versionLabels, weight, matchesSearch, parseGrams, resendSeconds, weighingFeedback, receiptEstimate } from "../../domain/staff-view";
import "./index.css";
import ProductionPanel from "./production-panel";

type Tab = "green" | "roasted" | "recipes" | "receipts" | "roastTasks" | "production";
type Data = { tab: "green"; list: GreenLot[] } | { tab: "roasted"; stock: RoastedStock }
  | { tab: "recipes"; list: RecipeSummary[] } | { tab: "receipts"; list: Receipt[]; options: ReceiptOptions | null } | { tab: "roastTasks"; list: RoastTask[] } | { tab: "production"; workspace: ProductionWorkspace };
const tabs: Array<[Tab, string]> = [["green", "生豆"], ["roasted", "熟豆"], ["recipes", "配方"], ["receipts", "入库"], ["roastTasks", "领料"], ["production", "生产"]];
const quality = (status: string) => qualityLabels[status] ?? status;
const date = (value: string | null) => value?.slice(0,10) ?? "未记录";
const operationKey = () => `mp-staff:${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`;
const web = () => Taro.setClipboardData({ data: "https://app.tbcoffeeos.com" });

function Empty({ text }: { text: string }) {
  return <View className="os-empty"><Text>{text}</Text></View>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View className="os-metric"><Text className="os-sub">{label}</Text><Text className="os-value">{value}</Text></View>;
}

export default function WorkspacePage() {
  const [authMode, setAuthMode] = useState<"login" | "register" | "verify" | "forgot" | "wechat">("login");
  const [otpKind, setOtpKind] = useState<"signup" | "login">("signup");
  const [otp, setOtp] = useState("");
  const [resendAfter, setResendAfter] = useState(0);
  const [clock, setClock] = useState(Date.now);
  const seconds = resendSeconds(resendAfter, clock);
  function beginCooldown() {
    const now = Date.now();
    setClock(now);
    setResendAfter(now + 60000);
  }
  useEffect(() => {
    if (!resendAfter || Date.now() >= resendAfter) return;
    setClock(Date.now());
    const timer = setInterval(() => {
      const now = Date.now();
      setClock(now);
      if (now >= resendAfter) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendAfter]);
  const [invite, setInvite] = useState("");
  const [applications, setApplications] = useState<StudioApplication[]>([]);
  const [applicationName, setApplicationName] = useState("");
  const [applicationDetails, setApplicationDetails] = useState("");
  const pendingApplication = useRef<{id:string; name:string; details:string} | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [account, setAccount] = useState(getStaffSession()?.email ?? "");
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [studio, setStudio] = useState<Workspace | null>(null);
  const [context, setContext] = useState<StaffContext | null>(null);
  const [tab, setTab] = useState<Tab>("green");
  const [overview, setOverview] = useState(true);
  const [activeBatch, setActiveBatch] = useState("");
  const [bulkStock, setBulkStock] = useState<number | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [version, setVersion] = useState<RecipeVersion | null>(null);
  const [plan, setPlan] = useState<RecipePlan | null>(null);
  const [grams, setGrams] = useState("");
  const [receiptLot, setReceiptLot] = useState("");
  const [receiptLocation, setReceiptLocation] = useState("");
  const [receiptGrams, setReceiptGrams] = useState("");
  const [receiptCost,setReceiptCost] = useState("");
  const [receiptQuality, setReceiptQuality] = useState<"pending" | "released">("pending");
  const [receiptNotes, setReceiptNotes] = useState("");
  const [pendingReceipt, setPendingReceipt] = useState<{studioId: string; payload: Record<string, unknown>; summary: string} | null>(null);
  const [pendingProduction,setPendingProduction]=useState<{studioId:string;payload:Record<string,unknown>;summary:string}|null>(null);
  const [actual, setActual] = useState<Record<string, string>>({});
  const [queue, setQueue] = useState<StockQueue>("全部");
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
    setData(null); setBulkStock(null);
    setVersion(null);
    setPlan(null);
    setGrams("");
    setActual({});
    setReceiptLot(""); setReceiptLocation(""); setReceiptGrams(""); setReceiptCost(""); setReceiptQuality("pending"); setReceiptNotes("");
    setExpanded("");
    setSearch(""); setQueue("全部");
    setLimit(50);
  }
  function resetWorkspace() {
    serial.current++;
    selected.current = null; setActiveBatch("");
    selectedTab.current = "green";
    setStudio(null); setContext(null); setTab("green"); setOverview(true);
    clearDetails();
  }
  function handleError(cause: unknown, requestSerial?: number) {
    if (requestSerial !== undefined && requestSerial !== serial.current) return;
    if (!getStaffSession()) {
      setAccount(""); setWorkspaces([]); setApplications([]); setInvite(""); pendingApplication.current = null; setPendingReceipt(null); setPendingProduction(null); resetWorkspace();
    }
    setError(cause instanceof Error ? cause.message : "操作失败，请重试。");
  }

  async function loadWorkspaces() {
    const id = ++serial.current;
    setLoading(true); setError("");
    try {
      const accountSession = getStaffSession();
      if (!accountSession) { setAccount(""); setWorkspaces([]); setApplications([]); setInvite(""); pendingApplication.current = null; setPendingReceipt(null); setPendingProduction(null); resetWorkspace(); setLoading(false); return; }
      const [list, apps] = await Promise.all([
        listStaffWorkspaces(), listStaffApplications().catch((err: unknown) => {
          if (!getStaffSession()) throw err;
          return null;
        }),
      ]);
      if (id !== serial.current) return;
      setAccount(getStaffSession()?.email ?? "");
      setWorkspaces(list); setApplications(apps ?? []);
      if (!apps) setError("申请记录暂不可用，请刷新后核对。");
      // Always require an explicit selection; no first-row/default inference.
    } catch (cause) { handleError(cause, id); }
    finally { if (id === serial.current) setLoading(false); }
  }

  async function loadTab(workspace: Workspace, next: Tab, summary = false) {
    const id = ++serial.current;
    setLoading(true); setError(""); setMessage(""); clearDetails(); setContext(null);
    selectedTab.current = next; setTab(next);
    try {
      // Stock responses already include the server-verified context.
      let target = next;
      if (next === "recipes" || next === "roastTasks" || next === "production") {
        const live = await staffGet<StaffContext>("context", workspace.id);
        if (id !== serial.current) return;
        if (live.studioId !== workspace.id) throw new Error("工作室上下文不一致，请重新选择。");
        if (!live.canReadRecipes) target = "green";
      }
      selectedTab.current = target; setTab(target);
      let value: Data;
      let verified: StaffContext;
      if (target === "green") {
        const response = summary ? await staffSummary(workspace.id) :
          await staffGet<StaffResponse<GreenLot[]>>(target, workspace.id);
        value = { tab: target, list: response.items }; verified = response.context;
        if (summary && id === serial.current && verified.studioId === workspace.id)
          setBulkStock("bulkGrams" in response && typeof response.bulkGrams === "number" ? response.bulkGrams : null);
      } else if (target === "roasted") {
        const response = await staffGet<StaffResponse<RoastedStock>>(target, workspace.id);
        value = { tab: target, stock: response.items }; verified = response.context;
      } else if (target === "recipes") {
        const response = await staffGet<StaffResponse<RecipeSummary[]>>(target, workspace.id);
        value = { tab: target, list: response.items }; verified = response.context;
      } else if (target === "production") {
        const response=await staffGet<StaffResponse<ProductionWorkspace>>("production", workspace.id);
        value={tab:target,workspace:response.items}; verified=response.context;
      } else if (target === "roastTasks") {
        const response = await staffGet<StaffResponse<RoastTask[]>>(target, workspace.id);
        value = { tab: target, list: response.items }; verified = response.context;
      } else {
        const response = await staffGet<StaffResponse<Receipt[]>>(target, workspace.id);
        const options = response.context.canWrite
          ? await staffGet<StaffResponse<ReceiptOptions>>("receiptOptions", workspace.id) : null;
        if (options && options.context.studioId !== workspace.id) throw new Error("工作室上下文不一致。");
        value = { tab: target, list: response.items, options: options?.items ?? null }; verified = options?.context ?? response.context;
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
    selected.current = workspace; setStudio(workspace); setOverview(true);
    await loadTab(workspace, "green", true);
  }

  async function refresh() {
    if (action.current) return;
    const active = selected.current;
    if (active) await loadTab(active, selectedTab.current, overview);
    else await loadWorkspaces();
  }

  useDidShow(() => { void refresh(); });
  useDidHide(() => {
    serial.current++;
    clearDetails(); setContext(null); setLoading(false); setPassword("");
  });
  usePullDownRefresh(() => { void refresh().finally(() => Taro.stopPullDownRefresh()); });

  function switchAuth(mode: typeof authMode) {
    if (action.current) return;
    setOtpKind("signup"); setAuthMode(mode); setPassword(""); setOtp(""); setError(""); setMessage("");
  }

  async function wechatAction(kind: "send" | "manage") {
    if (action.current || (kind === "send" && Date.now() < resendAfter)) return;
    action.current = true; setBusy(true); setError(""); setMessage("");
    const id = ++serial.current;
    try {
      if (kind === "send") {
        await sendWechatOtp();
        if (id !== serial.current) return;
        setAuthMode("wechat"); setPassword(""); setOtp(""); beginCooldown();
        setMessage("已向微信绑定的 OS 邮箱发送验证码。");
      } else {
        const { linked } = await staffWechat("status");
        if (id !== serial.current) return;
        const result = await Taro.showModal({
          title: linked ? "解除微信绑定" : "绑定当前微信",
          content: linked ? `解除 ${account} 的微信登录绑定？不影响商城和已有订单。` :
            `将当前微信绑定至 ${account}？以后可用微信和邮箱验证码登录员工工作台。商城身份保持独立。`,
          confirmText: linked ? "解除绑定" : "确认绑定",
        });
        if (!result.confirm || id !== serial.current) return;
        const saved = await staffWechat(linked ? "unbind" : "bind");
        if (id === serial.current) setMessage(saved.linked ? "已绑定微信和当前邮箱。" : "已解除微信绑定。");
      }
    } catch (cause) { handleError(cause, id); }
    finally { action.current = false; setBusy(false); }
  }

  async function signIn() {
    if (action.current || (authMode !== "wechat" && !email.trim())) return;
    if ((authMode === "login" || authMode === "register") && !password) return;
    if ((authMode === "register" || authMode === "forgot") && Date.now() < resendAfter) {
      setError("请稍后再发送邮件。"); return;
    }
    if (authMode === "register" && password.length < 12) { setError("密码至少 12 个字符。"); return; }
    if ((authMode === "verify" || authMode === "wechat") && !/^\d{6}$/.test(otp)) { setError("请输入 6 位验证码。"); return; }
    action.current = true; setBusy(true); setError(""); setMessage("");
    const id = ++serial.current;
    const address = email.trim().toLowerCase();
    try {
      if (authMode === "register") {
        await registerStaff(address,password);
        if (id === serial.current) { setOtpKind("signup"); setAuthMode("verify"); setOtp(""); beginCooldown(); setMessage("请查看最新邮件，在这里输入 6 位验证码。若已经点击确认链接，直接使用密码登录。"); }
        return;
      }
      if (authMode === "forgot") {
        await recoverStaffPassword(address);
        beginCooldown();
        if (id === serial.current) setMessage("若邮箱可重置密码，将收到邮件。请通过邮件在 Web OS 完成重置，然后回到小程序登录。");
        return;
      }
      const value = authMode === "wechat" ? await verifyWechatOtp(otp) : authMode === "verify" ? await verifyStaffEmail(address,otp) : await loginStaff(address,password);
      if (id !== serial.current) { clearStaffSession(); return; }
      setAccount(value.email); setResendAfter(0); setPassword(""); setOtp(""); setAuthMode("login");
      resetWorkspace();
      await loadWorkspaces();
    } catch (cause) {
      if (id === serial.current && cause instanceof StaffApiError && cause.code === "EMAIL_UNVERIFIED") { setOtpKind("signup"); setAuthMode("verify"); }
      handleError(cause, id);
    } finally { setPassword(""); setOtp(""); action.current = false; setBusy(false); }
  }

  async function resend(kind = otpKind) {
    if (action.current || !email.trim()) return;
    if (Date.now() < resendAfter) { setError("请在上次发送 60 秒后再重试。"); return; }
    action.current = true; setBusy(true); setError(""); setMessage("");
    try {
      await resendStaffVerification(email.trim().toLowerCase(), kind);
      setAuthMode("verify"); setOtpKind(kind); setOtp(""); setPassword("");
      beginCooldown(); setMessage(kind === "login" ? "若账号已注册，请查看最新登录验证码。新用户请先注册。" : "若需要邮件验证，请使用最新邮件中的验证码。");
    } catch(cause) { handleError(cause); }
    finally { action.current = false; setBusy(false); }
  }

  async function acceptInvite() {
    if (action.current || !invite.trim() || !getStaffSession()) return;
    action.current=true; setBusy(true); setError(""); setMessage("");
    const id=serial.current;
    try {
      const result=await Taro.showModal({title:"加入邀请工作室",content:`当前账号：${account}。确认接受此账号收到的邀请？`,confirmText:"接受邀请"});
      if (!result.confirm || id!==serial.current) return;
      await staffPost<{studioId:string;role:string}>({action:"acceptInvite",invite:invite.trim()});
      setInvite("");
      if (id===serial.current) { await loadWorkspaces(); setMessage("已加入工作室，请从列表选择。"); }
    } catch(cause) { handleError(cause,id); }
    finally { action.current=false; setBusy(false); }
  }

  async function applyStudio() {
    if (action.current || !getStaffSession() || !applicationName.trim()) return;
    if (applications.some(app=>app.status==="pending")) {setError("已有待审核申请，请先等待平台处理。");return;}
    const id=serial.current;
    const prior=pendingApplication.current;
    const name=applicationName.trim(), details=applicationDetails.trim();
    if (prior && (prior.name!==name || prior.details!==details)) {setError("上次申请结果未确认，请刷新并保持原申请内容重试。");return;}
    // Random request ID is an idempotency key, never a credential.
    const requestId=prior?.id ?? "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,ch=>{const r=Math.floor(Math.random()*16);return (ch==="x"?r:(r&3)|8).toString(16);});
    pendingApplication.current={id:requestId,name,details};
    action.current=true;setBusy(true);setError("");setMessage("");
    try {
      await staffPost({action:"applyStudio",requestId,name,details});
      pendingApplication.current=null;setApplicationName("");setApplicationDetails("");
      if(id===serial.current){await loadWorkspaces();setMessage("工作室申请已提交，审核结果将与 Web OS 同步。");}
    } catch(cause) {handleError(cause,id);}
    finally {action.current=false;setBusy(false);}
  }

  async function signOut() {
    if (action.current) return;
    action.current = true; setBusy(true); setError("");
    if (pendingReceipt || pendingProduction) {
      const confirmation = await Taro.showModal({title: "有未确认的经营请求", content: "退出后将清除本机重试信息。请先在 Web 核对流水，避免重复建单。", confirmText: "仍然退出"});
      if (!confirmation.confirm) { action.current = false; setBusy(false); return; }
    }
    setPendingReceipt(null); setPendingProduction(null);
    resetWorkspace();
    try { await logoutStaff(); }
    catch { setMessage("已退出本机员工账号，云端会话撤销暂未确认。"); }
    finally {
      setAccount(""); setEmail(""); setPassword(""); setOtp(""); setWorkspaces([]); setApplications([]); setInvite(""); setApplicationName(""); setApplicationDetails(""); pendingApplication.current=null; setAuthMode("login");
      setLoading(false); setBusy(false); action.current = false;
    }
  }

  async function openVersion(versionId: string) {
    const active = selected.current;
    if (!active || !context?.canReadRecipes || action.current) return;
    const id = ++serial.current;
    setLoading(true); setError(""); setVersion(null); setPlan(null); setGrams(""); setActual({});
    try {
      const result = await staffGet<StaffResponse<RecipeVersion>>("version", active.id, versionId);
      if (id !== serial.current) return;
      if (result.context.studioId !== active.id || !result.context.canReadRecipes) throw new Error("配方权限已失效，请重新选择工作室。");
      setContext(result.context); setVersion(result.items); setGrams(String(result.items.baseWeight));
      void Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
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
    action.current = true; setBusy(true); setError(""); setPlan(null); setActual({});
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
        content: `${active.name}，${receipt.lines.length} 项，${weight(receipt.lines.reduce((sum, line) => sum + line.grams, 0))}。过账后写入库存流水，不可直接修改。`,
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

  async function createReceipt() {
    const active = selected.current;
    if (!active || !context?.canWrite || action.current || data?.tab !== "receipts") return;
    if (pendingReceipt && pendingReceipt.studioId !== active.id) {
      setError("另一个工作室有未确认入库，请切回原工作室核对。"); return;
    }
    const quantity = parseGrams(receiptGrams);
    if (!pendingReceipt && (!quantity || !receiptLot || !receiptLocation || (receiptCost!=="" && (!/^\d+$/.test(receiptCost) || Number(receiptCost)>10000000)))) {
      setError("请选择批次、仓位并填写整数克数。"); return;
    }
    const lotName = data.options?.lots.find(l => l.id === receiptLot)?.name ?? "";
    const locationName = data.options?.locations.find(l => l.id === receiptLocation)?.name ?? "";
    const pending = pendingReceipt ?? {
      studioId: active.id,
      payload: { action: "createReceipt", studioId: active.id, idempotencyKey: operationKey(),
        notes: receiptNotes.trim(), lines: [{ greenBeanLotId: receiptLot, locationId: receiptLocation,
          quantityGrams: quantity, qualityStatus: receiptQuality, ...(receiptCost!==""?{unitCostPerGramMinor:Number(receiptCost)}:{}) }] },
      summary: `${lotName}，${locationName}，${quantity} g，${quality(receiptQuality)}`,
    };
    action.current = true; setBusy(true); setError("");
    const id = serial.current;
    try {
      const confirm = await Taro.showModal({title: "确认新建并过账", content: `${active.name}，${pending.summary}。将写入库存流水。`, confirmText: "确认入库"});
      if (!confirm.confirm || id !== serial.current) return;
      setPendingReceipt(pending);
      const result = await staffPost<{ documentId: string; posted: boolean }>(pending.payload);
      if (!result.posted || !result.documentId) throw new Error("入库结果未确认。");
      setPendingReceipt(null);
      if (id !== serial.current) return;
      await loadTab(active, "receipts");
      if (selected.current?.id === active.id) setMessage(`已入库，单号 ${result.documentId.slice(0,8)}。可切换生豆核对。`);
    } catch (cause) {
      if (!pendingReceipt && cause instanceof StaffApiError && [400,403,404,409,422].includes(cause.status)) setPendingReceipt(null);
      handleError(cause, id);
      if (id === serial.current) setMessage("若请求中断，请使用原请求重试；退出前请在 Web 核对流水，勿重复建单。");
    } finally { action.current = false; setBusy(false); }
  }

  async function issueTask(task: RoastTask) {
    const active = selected.current;
    if (!active || !context?.canWrite || action.current || task.status !== "draft" || !task.lines.length ||
        !task.lines.every(line => line.valid && parseGrams(actual[line.id] ?? "") === line.grams)) return;
    const expectedLines = task.lines.map(line => ({id: line.id, grams: line.grams}));
    action.current = true; setBusy(true); setError("");
    const id = serial.current;
    try {
      const confirm = await Taro.showModal({title: "确认烘焙领料", content: `${active.name}，${task.code}，${weight(task.lines.reduce((sum,line) => sum + line.grams,0))}。逐项称量已核对，确认后扣减可用生豆。`, confirmText: "确认领料"});
      if (!confirm.confirm || id !== serial.current) return;
      const result = await staffPost<{batchId: string; status: string}>({action:"issueRoastBatch", studioId:active.id,
        batchId:task.id, idempotencyKey:operationKey(), expectedLines});
      if (result.batchId !== task.id || !["ready","roasting"].includes(result.status)) throw new Error("领料未确认，请刷新。");
      if (id !== serial.current) return;
      await loadTab(active,"roastTasks");
      if (selected.current?.id === active.id) setMessage("领料成功，烘焙炉次已就绪。");
    } catch (cause) {
      handleError(cause,id);
      if (id === serial.current) setMessage("结果未确认时请刷新炉次；同一炉次不会重复扣减。");
    } finally { action.current = false; setBusy(false); }
  }

  async function runProduction(payload?:Record<string,unknown>, summary="") {
    const active=selected.current;
    if(!active||!context?.canWrite||action.current) return;
    if(pendingProduction && pendingProduction.studioId!==active.id){setError("另一个工作室有未确认请求，请切回核对。");return;}
    if(pendingProduction && payload){setError("先处理上一次未确认的生产请求。");return;}
    const pending=pendingProduction??(payload?{studioId:active.id,payload:{...payload,action:"production",studioId:active.id,idempotencyKey:operationKey()},summary}:null);
    if(!pending)return;
    action.current=true;setBusy(true);setError("");setMessage("");
    const id=serial.current;
    try {
      const confirm=await Taro.showModal({title:"确认经营操作",content:active.name+"，"+pending.summary,confirmText:"确认提交"});
      if(!confirm.confirm||id!==serial.current)return;
      setPendingProduction(pending);
      const result=await staffPost<{ok:boolean;status?:string}>(pending.payload);
      if(!result.ok)throw new Error("未确认结果");
      setPendingProduction(null);
      if(id===serial.current){setOverview(false);await loadTab(active,"production");if(selected.current?.id===active.id)setMessage("操作成功，网页版与小程序云端数据已同步。");}
    } catch(cause) {
      if(!pendingProduction && cause instanceof StaffApiError && [400,403,404,409,422].includes(cause.status))setPendingProduction(null);
      handleError(cause,id);
      if(id===serial.current)setMessage("若结果未确认，请使用原请求重试，不要重复建单。");
    } finally {action.current=false;setBusy(false);}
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
    <View className="os-page os-access">
      <View className="access-brand">
        <View className="os-head"><Text>三兄弟咖啡</Text><Text>Coffee OS</Text></View>
        <Text className="os-title">进入工作室</Text>
        <Text className="os-sub">使用与网页版相同的员工账号。</Text>
      </View>
      {errorBlock}{messageBlock}
      <View className="os-card">
        <Text className="os-heading">{authMode === "login" ? "员工登录" : authMode === "register" ? "注册 OS 账号" : authMode === "verify" ? "验证邮箱" : authMode === "wechat" ? "微信登录" : "找回密码"}</Text>
        {authMode !== "wechat" ? <View><Text className="os-label">邮箱</Text>
        <Input cursorSpacing={32} className="os-input" value={email} disabled={busy} placeholder="工作室账号邮箱" onInput={e => setEmail(e.detail.value)} /></View> : null}
        {authMode==="login" || authMode==="register" ? <View>
          <Text className="os-label">密码</Text>
          <Input cursorSpacing={32} className="os-input" password value={password} disabled={busy} placeholder={authMode==="register"?"至少 12 个字符":"请输入密码"} onInput={e => setPassword(e.detail.value)} />
        </View> : null}
        {authMode==="verify" || authMode==="wechat" ? <View>
          <Text className="os-label">邮件验证码</Text>
          <Input cursorSpacing={32} className="os-input os-code" type="number" maxlength={6} value={otp} disabled={busy} placeholder="6 位数字" onInput={e=>setOtp(e.detail.value.replace(/[^0-9]/g,"").slice(0,6))}/>
          <Text className="os-sub">{authMode==="wechat" ? "请在这里输入绑定邮箱收到的验证码，无需打开邮件链接。" : "请输入最新邮件中的验证码。已点链接完成验证的账号可直接返回密码登录。"}</Text>
        </View> : null}
        <Button className="os-primary" disabled={busy || ((authMode==="register"||authMode==="forgot")&&seconds>0) || (authMode!=="wechat"&&!email.trim()) || ((authMode==="login"||authMode==="register")&&!password) || ((authMode==="verify"||authMode==="wechat")&&!/^\d{6}$/.test(otp))} loading={busy} onClick={() => void signIn()}>{(authMode==="register"||authMode==="forgot")&&seconds>0 ? `${seconds} 秒后可重发` : authMode==="login"?"登录":authMode==="register"?"发送注册验证码":(authMode==="verify"||authMode==="wechat")?"验证并登录":"发送重置邮件"}</Button>
        {authMode==="verify" ? <Button className="os-secondary" disabled={busy || !email.trim() || seconds > 0} onClick={()=>void resend()}>{seconds ? `${seconds} 秒后可重发` : "重新发送验证码"}</Button> : null}
        {authMode==="login" ? <Button className="os-secondary" disabled={busy || seconds>0 || !email.trim()} onClick={()=>void resend("login")}>
          {seconds ? `${seconds} 秒后可重发` : "邮箱验证码登录"}
        </Button> : null}
        {TARO_APP_STAFF_WECHAT && (authMode==="login" || authMode==="wechat") ?
          <Button className="os-secondary" disabled={busy || seconds>0} onClick={()=>void wechatAction("send")}>
            {authMode==="login" ? "微信登录 · 验证绑定邮箱" : seconds ? `${seconds} 秒后可重发` : "重新发送验证码"}
          </Button> : null}
        {authMode==="login" ? <View>
          <View className="os-row"><Button className="os-link" disabled={busy} onClick={()=>switchAuth("register")}>注册新账号</Button><Button className="os-link" disabled={busy} onClick={()=>switchAuth("forgot")}>忘记密码</Button></View>
        </View> : <Button className="os-secondary" disabled={busy} onClick={()=>switchAuth("login")}>返回密码登录</Button>}
      </View>
      <View className="access-invite">
        <Text className="os-heading">收到工作室邀请？</Text>
        <Text className="os-sub">使用受邀邮箱登录或注册，验证后在工作室选择页粘贴邀请链接。</Text>
        {authMode === "login" ? <Button className="os-link" disabled={busy} onClick={()=>switchAuth("verify")}>输入注册验证码 →</Button> : null}
        <Button className="os-link" onClick={() => void web()}>复制 Web OS 地址</Button>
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
      )) : <Empty text="暂无有效工作室。可接受邀请或申请新工作室。" />}
      <View className="os-card">
        <Text className="os-heading">加入已有工作室</Text>
        <Text className="os-sub">使用受邀邮箱登录，粘贴邀请链接。成功后无需再次申请。</Text>
        <Input cursorSpacing={32} className="os-input" value={invite} disabled={busy} placeholder="粘贴 OS 邀请链接" onInput={e=>setInvite(e.detail.value)} />
        <Button className="os-primary" disabled={busy||!invite.trim()} onClick={()=>void acceptInvite()}>接受邀请</Button>
      </View>
      <View className="os-card">
        <Text className="os-heading">申请新工作室</Text>
        {applications.map(app=><View key={app.id} className="os-row"><View className="os-grow"><Text>{app.name}</Text><Text className="os-sub">{date(app.submittedAt)}{app.reason? `，${app.reason}`:""}</Text></View><Text>{app.status==="pending"?"审核中":app.status==="approved"?"已通过":app.status==="rejected"?"未通过":app.status}</Text></View>)}
        {!applications.some(app=>app.status==="pending") ? <View>
          <Text className="os-label">工作室名称</Text><Input cursorSpacing={32} className="os-input" maxlength={80} value={applicationName} disabled={busy} placeholder="工作室名称" onInput={e=>setApplicationName(e.detail.value)}/>
          <Text className="os-label">申请说明（选填）</Text><Input cursorSpacing={32} className="os-input" value={applicationDetails} disabled={busy} placeholder="经营范围" onInput={e=>setApplicationDetails(e.detail.value)}/>
          <Button className="os-secondary" disabled={busy||!applicationName.trim()} onClick={()=>void applyStudio()}>提交申请</Button>
        </View>:<Text className="os-sub">审核进度与 Web OS 同步。</Text>}
      </View>
      <Button className="os-secondary" disabled={busy || loading} onClick={() => void refresh()}>刷新工作室</Button>
      <Button className="os-secondary" onClick={() => void web()}>复制 Web OS 地址</Button>
      {TARO_APP_STAFF_WECHAT ? <Button className="os-secondary" disabled={busy || loading} onClick={()=>void wechatAction("manage")}>管理微信与邮箱绑定</Button> : null}
      <Button className="os-link" disabled={busy} onClick={() => void signOut()}>退出员工账号</Button>
    </View>
  );

  const visibleTabs = tabs.filter(([key]) => (key !== "recipes" && key !== "roastTasks" && key !== "production") || context?.canReadRecipes);
  const inventory = tab === "green" || tab === "roasted" || tab === "receipts";
  const lots = data?.tab === "green" && context ? data.list : null;
  const actions: Array<[Tab, string]> = [
    ["receipts", context?.canWrite ? "采购入库" : "入库记录"],
    ["production", "烘焙生产"], ["roastTasks", "生产领料"], ["recipes", "配方试算"],
  ];
  function enterModule(key: Tab) {
    if (busy || loading || !selected.current || (!overview && tab === key && data)) return;
    setOverview(false);
    void Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
    if (key !== tab || !data) void loadTab(selected.current, key);
    else { updateSearch(""); setQueue("全部"); }
  }
  function openOverview() {
    if (busy || loading || !selected.current || overview) return;
    setOverview(true);
    void Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
    void loadTab(selected.current, "green", true);
  }
  const sectionTitle = overview ? "今日工作" : version ? "配方试算" : inventory ? "库存" : tab === "recipes" ? "配方" : "生产";
  const subTabs = visibleTabs.filter(([key]) => inventory
    ? key === "green" || key === "roasted" || key === "receipts"
    : tab !== "recipes" && (key === "production" || key === "roastTasks"));
  return (
    <View className="os-page os-workspace">
      <View className={overview ? "workspace-header workspace-banner" : "workspace-header"}>
        <View className="os-head">
          <View className="os-grow">
            <Text className="os-studio-name">{context?.name ?? studio.name}{context ? " · " + staffRoleLabels[context.role] : ""}</Text>
            <Text className="os-title">{sectionTitle}</Text>
          </View>
          <Button className="os-small" disabled={busy} onClick={() => { resetWorkspace(); void loadWorkspaces(); }}>切换工作室</Button>
        </View>
        <View className="os-head">
          <Text className="os-sub">{loading ? "同步中…" : !data || !context ? "尚未同步" : context.canWrite ? "已同步 · 可经营操作" : "已同步 · 只读或套餐受限"}</Text>
          <Button className="os-small" disabled={loading || busy} onClick={() => void refresh()}>刷新</Button>
        </View>
      </View>
      {overview && lots ? <View>
        <View className="overview-metrics">
          <View className="overview-cell" onClick={() => enterModule("green")}>
            <Text className="os-sub">生豆在库</Text>
            <Text className="overview-number">{weight(lots.reduce((sum, lot) => sum + lot.onHand, 0))}</Text>
            <Text className="os-sub">可用 {weight(lots.reduce((sum, lot) => sum + lot.available, 0))}</Text>
          </View>
          <View className="overview-cell" onClick={() => enterModule("roasted")}>
            <Text className="os-sub">散装熟豆在库</Text>
            <Text className="overview-number">{bulkStock === null ? "待同步" : weight(bulkStock)}</Text>
            <Text className="os-sub">查看熟豆与成品 →</Text>
          </View>
        </View>
        <Text className="workspace-section">快捷操作</Text>
        <View className="workspace-tiles">
          {actions.filter(([key]) => visibleTabs.some(([k]) => k === key)).map(([key, label]) =>
            <Button key={key} className="workspace-tile" disabled={busy || loading} onClick={() => enterModule(key)}>{label}　→</Button>)}
        </View>
        <Text className="workspace-section">待处理</Text>
        {(["待检", "隔离"] as const).map(item =>
          <Button key={item} className="task-row" disabled={busy || loading} onClick={() => {enterModule("green"); setQueue(item);}}>
            <Text>{item === "待检" ? "生豆质量检验" : "隔离批次复核"}</Text>
            <Text className={stockQueue(lots, item).length ? "queue-alert" : "os-sub"}>{stockQueue(lots, item).length} 批　›</Text>
          </Button>)}
      </View> : null}
      {!overview && subTabs.length ? <View className="os-tabs os-modules">
        {subTabs.map(([key, label]) => <Button key={key} className={key === tab ? "os-tab os-selected" : "os-tab"} disabled={busy || loading} onClick={() => enterModule(key)}>{label}</Button>)}
      </View> : null}
      {errorBlock}{messageBlock}
      {loading && !data ? <Empty text="正在读取工作室台账…" /> : null}
      {!overview && data && (data.tab === "green" || data.tab === "roasted" || data.tab === "recipes") && !version
        ? <View className="os-search">
            <Input cursorSpacing={32} className="os-input" value={search} confirmType="search"
              placeholder={data.tab === "green" ? "名称、产地、批次或供应商" : data.tab === "recipes" ? "配方名、编号或类型" : "批次编号或质量状态"}
              onInput={e => updateSearch(e.detail.value)} />
            {search ? <Button className="os-small" onClick={()=>updateSearch("")}>清空</Button> : null}
          </View> : null}

      {!overview && data?.tab === "green" ? (() => {
        const matched = data.list.filter(lot => matchesSearch(search, lot.name, lot.code, lot.origin, lot.supplier, lot.process));
        const filtered = stockQueue(matched, queue);
        return <View>
          <View className="os-summary">
            <Metric label={search || queue !== "全部" ? "匹配在库" : "在库生豆"} value={weight(filtered.reduce((sum, lot) => sum + lot.onHand, 0))} />
            <Metric label={search || queue !== "全部" ? "匹配可用" : "可用生豆"} value={weight(filtered.reduce((sum, lot) => sum + lot.available, 0))} />
          </View>
          <View className="os-queue">
            {stockQueues.map(item => (
              <Button key={item} className={item === queue ? "queue-choice queue-current" : "queue-choice"}
                aria-label={item + "批次"} onClick={() => { setQueue(item); setLimit(50); setExpanded(""); }}>
                <Text>{item}</Text>
                <Text className="queue-total">{stockQueue(matched, item).length}</Text>
              </Button>
            ))}
          </View>
          <Text className="workspace-section inventory-list-title">批次明细（{filtered.length}）</Text>
          {!filtered.length ? <Empty text={queue !== "全部" ? "没有符合条件的批次，可切换至全部或清空搜索。" : search ? "未找到匹配批次。" : "暂无生豆批次，请在生产→豆档案创建批次，再入库。"} /> : filtered.slice(0, limit).map(lot => (
            <View className="os-ledger-line" key={lot.id}>
              <View className="os-head">
                <View className="os-grow"><Text className="os-heading">{lot.name}</Text><Text className="os-sub">{lot.code} / {lot.origin || "产地未填"}</Text></View>
                <View className="os-weight-right"><Text className="os-amount">{weight(lot.available)}</Text><Text className="os-sub">当前可用</Text></View>
              </View>
              <View className="os-stockline"><Text>在库 {weight(lot.onHand)}</Text><Text className={lot.pending > 0 ? "queue-alert" : ""}>待检 {weight(lot.pending)}</Text>{lot.quarantined > 0 ? <Text className="queue-alert">隔离 {weight(lot.quarantined)}</Text> : null}<Text>预留 {weight(lot.reserved)}</Text></View>
              <Button className="lot-expand" onClick={() => setExpanded(expanded === lot.id ? "" : lot.id)}>{expanded === lot.id ? "收起批次详情" : "查看批次详情"}</Button>
              {expanded === lot.id ? <View className="os-detail">
                <Text className="os-sub">供应商：{lot.supplier ?? "未填"}，入库日：{date(lot.receivedDate)}</Text>
                <Text className="os-sub">处理法：{lot.process ?? "未填"}，品种：{lot.variety ?? "未填"}</Text>
                <Text className="os-sub">隔离 {weight(lot.quarantined)}，不合格 {weight(lot.rejected)}</Text>
                {lot.locations.map((location,i) => <View className="os-row" key={`${location.location}-${i}`}><Text>{location.location}</Text><Text>可用 {weight(location.available)} / 在库 {weight(location.onHand)}</Text></View>)}
              </View> : null}
            </View>
          ))}
          {showMore(filtered.length)}
        </View>;
      })() : null}

      {!overview && data?.tab === "roasted" ? <View>
        <View className="os-summary">
          <Metric label="散装熟豆在库" value={weight(data.stock.roasted.reduce((sum, lot) => sum + lot.onHand, 0))} />
          <Metric label="成品可用" value={`${data.stock.finished.reduce((sum, lot) => sum + lot.available, 0)} 袋`} />
        </View>
        <View className="os-tabs"><View className={`os-tab ${roastedType === "roasted" ? "os-selected" : ""}`} onClick={() => {setRoastedType("roasted"); setLimit(50);}}>散装熟豆</View><View className={`os-tab ${roastedType === "finished" ? "os-selected" : ""}`} onClick={() => {setRoastedType("finished"); setLimit(50);}}>包装成品</View></View>
        {roastedType === "roasted" ? (() => {
          const list = data.stock.roasted.filter(lot => matchesSearch(search, lot.code, lot.batch, quality(lot.status)));
          return <View>{list.length ? list.slice(0,limit).map(lot => (
            <View className="os-ledger-line" key={lot.id}><View className="os-head"><View className="os-grow"><Text className="os-heading">{lot.code}</Text><Text className="os-sub">炉次 {lot.batch ?? "未关联"}，{date(lot.createdAt)}</Text></View><Text className="os-amount">{weight(lot.onHand)}</Text></View><Text className="os-status">{quality(lot.status)}</Text></View>
          )) : <Empty text="暂无匹配熟豆批次。" />}{showMore(list.length)}</View>;
        })() : (() => {
          const list = data.stock.finished.filter(lot => matchesSearch(search, lot.name, lot.code, quality(lot.status)));
          return <View>{list.length ? list.slice(0,limit).map(lot => (
            <View className="os-ledger-line" key={lot.id}><View className="os-head"><View className="os-grow"><Text className="os-heading">{lot.name}{lot.demo ? "（示例）" : ""}</Text><Text className="os-sub">{lot.code}，{lot.netWeight ? weight(lot.netWeight) : "规格未填"}，{date(lot.createdAt)}</Text></View><Text className="os-amount">{lot.available} 袋</Text></View>
              <View className="os-stockline"><Text>在库 {lot.onHand}</Text><Text>预留 {lot.reserved}</Text><Text>待检 {lot.pending}</Text></View><Text className="os-status">{quality(lot.status)}，隔离 {lot.quarantined}，不合格 {lot.rejected}</Text></View>
          )) : <Empty text="暂无匹配包装成品。" />}{showMore(list.length)}</View>;
        })()}
      </View> : null}

      {!overview && data?.tab === "recipes" && context?.canReadRecipes ? version ? (
        <View className="os-card recipe-card">
          <Button className="os-link" disabled={busy} onClick={() => {serial.current++; setVersion(null); setPlan(null);setActual({});setError("");setLoading(false);}}>返回配方列表</Button>
          <Text className="os-heading">{version.name}{version.demo ? "（示例）" : ""}</Text><Text className="os-sub">{modeLabels[version.mode] ?? version.mode}，{version.label}，{versionLabels[version.status] ?? version.status}</Text>
          {version.ingredients.length ? <View className="ratio-list">
            <View className="formula-bar">{version.ingredients.map((item, index) =>
              <View key={item.id} className={"formula-segment tone-" + (index % 4)} style={{ width: Math.max(0, Math.min(100, item.ratioBps / 100)) + "%" }} />
            )}</View>
            {version.ingredients.map(item => <View className="ratio-item" key={item.id}>
              <View className="os-head"><Text className="os-grow">{item.name}</Text><Text className="ratio-number">{(item.ratioBps/100).toFixed(2)}%</Text></View>
            </View>)}
            <Text className="os-sub">比例合计 {version.ingredients.reduce((sum, item) => sum + item.ratioBps, 0) / 100}%</Text>
          </View> : <Empty text="此版本暂无配料明细。" />}
          {version.status === "published" && version.mode !== "packaging_bom" && version.ingredients.length ? <View>
            <Text className="os-label">目标投入重量（克）</Text>
            <View className="weigh-target"><Input cursorSpacing={32} className="os-input" type="number" disabled={busy} value={grams} onInput={e => {setGrams(e.detail.value);setPlan(null);setActual({});}} /><Text>g</Text></View>
            <View className="weigh-columns">
              <Button className="os-secondary" disabled={busy} onClick={() => {setGrams(String(version.baseWeight)); setPlan(null); setActual({}); setError("");}}>重置试算</Button>
              <Button className="os-primary" disabled={busy || !parseGrams(grams)} loading={busy} onClick={() => void calculate()}>计算配料</Button>
            </View>
            <Text className="os-sub">仅试算，不保存、不扣减库存。</Text>
            {plan ? <View className="weighing-plan">
              <View className="os-head"><Text className="os-heading">称量清单</Text><Text className="os-sub">{plan.basis} / {weight(plan.grams)}</Text></View>
              <View className="weigh-progress"><Text>已核对 {plan.lines.filter(line => parseGrams(actual[`recipe-${line.lineNo}`] ?? "") === line.plannedGrams).length}/{plan.lines.length} 项</Text><Text>临时核对</Text></View>
              {plan.lines.map(line => <View className="weigh-line" key={line.lineNo}>
                <Text className="os-heading">{line.name} · {line.targetRatioBps / 100}%</Text>
                <View className="weigh-columns">
                  <View><Text className="os-sub">目标重量</Text><Text className="weigh-goal">{line.plannedGrams} g</Text></View>
                  <View><Text className="os-sub">实际重量（g）</Text><Input cursorSpacing={32} className="os-input" type="number" placeholder="输入克数" value={actual[`recipe-${line.lineNo}`] ?? ""} onInput={e => setActual(old => ({...old,[`recipe-${line.lineNo}`]:e.detail.value}))}/></View>
                </View>
                <Text className={`os-scale-readout ${parseGrams(actual[`recipe-${line.lineNo}`] ?? "") === line.plannedGrams ? "weigh-match" : ""}`}>{weighingFeedback(actual[`recipe-${line.lineNo}`], line.plannedGrams)}</Text>
              </View>)}
              <View className="os-row"><Text>目标合计</Text><Text className="os-amount">{plan.lines.reduce((sum, line) => sum + line.plannedGrams, 0)} g</Text></View>
            </View> : null}
          </View> : <Text className="os-sub">未发布或包装配方请在 Web OS 管理。</Text>}
        </View>
      ) : (() => {
        const list = data.list.filter(item => matchesSearch(search, item.name, item.code, modeLabels[item.mode]));
        return <View>{list.length ? list.slice(0,limit).map(recipe => (
          <View className="os-card" key={recipe.id}>
            <Text className="os-heading">{recipe.name}{recipe.demo ? "（示例）" : ""}</Text><Text className="os-sub">{recipe.code}，{modeLabels[recipe.mode] ?? recipe.mode}</Text>
            {recipe.versions.length ? recipe.versions.map(v => <View className="os-row" key={v.id} onClick={() => {if(!loading && !busy) void openVersion(v.id);}}><Text>{v.label}，{versionLabels[v.status] ?? v.status}</Text><Text>{weight(v.baseWeight)} ›</Text></View>) : <Text className="os-sub">暂无版本。</Text>}
          </View>
        )) : <Empty text="暂无匹配配方。" />}{showMore(list.length)}</View>;
      })() : null}

      {!overview && data?.tab === "receipts" ? <View>
        {context?.canWrite && data.options ? <View className="os-card">
          <Text className="os-heading">生豆到货入库</Text>
          {pendingReceipt ? <View>
            <Text className="os-sub">{pendingReceipt.studioId === studio.id ? `未确认：${pendingReceipt.summary}` : "另一个工作室有未确认的经营请求，请切回核对。"}</Text>
            <Button className="os-primary" disabled={busy || pendingReceipt.studioId !== studio.id} onClick={() => void createReceipt()}>使用原请求重试</Button>
            {pendingReceipt.studioId === studio.id ? <Button className="os-link" disabled={busy} onClick={() => {void Taro.showModal({title:"清除重试信息",content:"仅在 Web OS 已核实原入库流水后清除。清除不撤销已过账单据。",confirmText:"已核对"}).then(result=>{if(result.confirm)setPendingReceipt(null);});}}>已在 Web 核对，清除重试信息</Button>:null}
          </View> : data.options.lots.length && data.options.locations.length ? <View>
            <Text className="os-label">生豆批次</Text>
            <Picker mode="selector" range={data.options.lots.map(l => l.name)} disabled={busy} onChange={e => setReceiptLot(data.options?.lots[Number(e.detail.value)]?.id ?? "")}><View className="os-picker">{data.options.lots.find(l => l.id === receiptLot)?.name ?? "选择已有批次 ›"}</View></Picker>
            <Text className="os-label">库位</Text>
            <Picker mode="selector" range={data.options.locations.map(l => l.name)} disabled={busy} onChange={e => setReceiptLocation(data.options?.locations[Number(e.detail.value)]?.id ?? "")}><View className="os-picker">{data.options.locations.find(l => l.id === receiptLocation)?.name ?? "选择库位 ›"}</View></Picker>
            <Text className="os-label">入库重量（克）</Text>
            <Input cursorSpacing={32} className="os-input" type="number" value={receiptGrams} disabled={busy} placeholder="例如 5000" onInput={e => setReceiptGrams(e.detail.value)}/>
            <Text className="os-label">采购单位成本（分/克，选填）</Text>
            <Input cursorSpacing={32} className="os-input" type="number" value={receiptCost} disabled={busy} placeholder="1 分/克 = 10 元/kg" onInput={e=>setReceiptCost(e.detail.value)}/>
            {receiptCost !== "" && <Text className="os-scale-readout">{receiptEstimate(receiptGrams, receiptCost)}</Text>}
            <Text className="os-label">初始质量</Text>
            <Picker mode="selector" range={["待检","已放行"]} value={receiptQuality === "pending" ? 0 : 1} disabled={busy} onChange={e => setReceiptQuality(Number(e.detail.value) === 1 ? "released" : "pending")}><View className="os-picker">{quality(receiptQuality)} ›</View></Picker>
            <Text className="os-label">备注（可选）</Text>
            <Input cursorSpacing={32} className="os-input" value={receiptNotes} disabled={busy} placeholder="到货说明" onInput={e => setReceiptNotes(e.detail.value)}/>
            <Button className="os-primary" disabled={busy || !receiptLot || !receiptLocation || !parseGrams(receiptGrams)} loading={busy} onClick={() => void createReceipt()}>新建并过账</Button>
          </View> : <Text className="os-sub">请在生产→豆档案创建批次；库位在 Web OS 配置。</Text>}
        </View> : null}
        <Text className="os-heading">待过账单据</Text><Text className="os-sub">新建批次、修改和冲销在 Web OS 完成。</Text>
        {data.list.length ? data.list.slice(0,limit).map(receipt => (
          <View className="os-card" key={receipt.id}>
            <Text className="os-heading">{date(receipt.createdAt)}，待过账</Text><Text className="os-sub">{receipt.notes ?? "生豆入库单"}，{receipt.id.slice(0,8)}</Text>
            {receipt.lines.length ? receipt.lines.map((line,i) => <View className="os-row" key={i}><View className="os-grow"><Text>{line.lot}</Text><Text className="os-sub">{line.location}，{quality(line.quality)}</Text></View><Text>{weight(line.grams)}</Text></View>) : <Text className="os-sub">单据无明细，需在 Web 检查。</Text>}
            <Button className="os-primary" disabled={busy || !context?.canWrite || !receipt.lines.length} loading={busy} onClick={() => void postReceipt(receipt)}>确认过账</Button>
          </View>
        )) : <Empty text="暂无待过账入库单。" />}
        {showMore(data.list.length)}
      </View> : null}
      {pendingReceipt && (overview || tab !== "receipts") ? <View className="os-card"><Text className="os-heading">有未确认的入库请求</Text><Text className="os-sub">{pendingReceipt.studioId === studio.id ? pendingReceipt.summary : "请切回发起请求的工作室。"}</Text><Button className="os-secondary" disabled={busy || loading || pendingReceipt.studioId !== studio.id} onClick={() => enterModule("receipts")}>前往入库核对</Button></View> : null}
      {pendingProduction?<View className="os-card"><Text className="os-heading">未确认的生产操作</Text><Text className="os-sub">{pendingProduction.studioId===studio.id?pendingProduction.summary:"请切换回发起操作的工作室。"}</Text><Button className="os-primary" disabled={busy||pendingProduction.studioId!==studio.id||!context?.canWrite} onClick={()=>void runProduction()}>原请求重试</Button><Button className="os-link" disabled={busy} onClick={()=>void Taro.showModal({title:"清除重试信息",content:"仅在已于 Web OS 核对真实流水后清除，清除不会撤销单据。",confirmText:"已核对"}).then(r=>{if(r.confirm)setPendingProduction(null);})}>已核对，清除重试信息</Button></View>:null}
      {!overview && data?.tab === "production" && context?.canReadRecipes ? <ProductionPanel batchId={activeBatch} onBatchChange={setActiveBatch} data={data.workspace} context={context} busy={busy||!!pendingProduction} run={(payload,summary)=>void runProduction(payload,summary)}/>:null}
      {!overview && data?.tab === "roastTasks" && context?.canReadRecipes ? <View>
        <Text className="os-sub">按库位取豆、逐项称量，确认后进入烘焙。只扣减已放行的可用生豆。</Text>
        {data.list.length ? data.list.slice(0,limit).map(task => <View className="os-card" key={task.id}>
          <View className="os-head"><Text className="os-heading">{task.code}</Text><Text className="os-status">{task.status === "draft" ? "待领料" : task.status === "ready" ? "已就绪" : task.status === "awaiting_review" ? "待复核" : "烘焙中"}</Text></View>
          {task.lines.length ? task.lines.map(line => <View className="os-detail" key={line.id}>
            <Text>{line.name}</Text><View className="os-row"><Text className="os-sub">{line.location}</Text><Text>目标 {weight(line.grams)}</Text></View>
            {task.status === "draft" && context.canWrite && line.valid ? <View><Input cursorSpacing={32} className="os-input" type="number" disabled={busy} placeholder="实际称量（克）" value={actual[line.id] ?? ""} onInput={e => setActual(old => ({...old,[line.id]:e.detail.value}))}/><Text className="os-sub">{parseGrams(actual[line.id] ?? "") === line.grams ? "已核对" : "实际克数须与计划一致"}</Text></View> : <Text className="os-sub">已领 {weight(line.issued)}{task.status === "draft" ? "，请在 Web 核对" : ""}</Text>}
          </View>) : <Text className="os-sub">尚无投入明细。</Text>}
          {task.status === "draft" && context.canWrite ? <Button className="os-primary" loading={busy} disabled={busy || !task.lines.length || !task.lines.every(line => line.valid && parseGrams(actual[line.id] ?? "") === line.grams)} onClick={() => void issueTask(task)}>确认领料并扣库</Button> : null}
        </View>) : <Empty text="暂无待领料或生产中的烘焙任务。请在 Web 创建炉次。" />}{showMore(data.list.length)}
      </View> : null}
      {overview ? <View className="os-footer">
        <Button className="os-link" onClick={() => void web()}>复制 Web OS 地址</Button>
        <Button className="os-link" disabled={busy} onClick={() => void signOut()}>退出员工账号</Button>
      </View> : null}
      <View className="station-nav">
        <Button className={overview ? "station-item current" : "station-item"} disabled={busy || loading} onClick={openOverview}>工作台</Button>
        <Button className={!overview && inventory ? "station-item current" : "station-item"} disabled={busy || loading} onClick={() => enterModule("green")}>库存</Button>
        {context?.canReadRecipes ? <Button className={!overview && tab === "recipes" ? "station-item current" : "station-item"} disabled={busy || loading} onClick={() => enterModule("recipes")}>配方</Button> : null}
        {context?.canReadRecipes ? <Button className={!overview && (tab === "production" || tab === "roastTasks") ? "station-item current" : "station-item"} disabled={busy || loading} onClick={() => enterModule("production")}>生产</Button> : null}
      </View>
    </View>
  );
}
