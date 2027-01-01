import { Button, Input, Picker, Text, View } from "@tarojs/components";
import { useState } from "react";
import type { ProductionWorkspace, StaffContext } from "../../services/staff-api";
import { planOverview, roastPreview, stepScore, validScore } from "../../domain/production-view";
import { parseGrams, qualityLabels, weight } from "../../domain/staff-view";

type Option = {id:string;name:string};
type Props = {batchId:string;onBatchChange:(id:string)=>void;data:ProductionWorkspace;context:StaffContext;busy:boolean;run:(payload:Record<string,unknown>,summary:string)=>void};
type Line = {lot:string;location:string;grams:string};
type Ratio = {name:string;ratio:string};
const events: Array<[string,string]> = [["charge","投豆"],["tp","回温"],["yellow","转黄"],["fcs","一爆始"],["fce","一爆结束"],["drop","下豆"]];
const decisions: Option[] = [{id:"released",name:"放行"},{id:"retest",name:"待复测"},{id:"quarantined",name:"隔离"},{id:"rejected",name:"不合格"},{id:"keep_pending",name:"保持原状态"}];
const integer = (raw:string) => /^[0-9]+$/.test(raw) && Number.isSafeInteger(Number(raw)) && Number(raw)<=10000000 ? Number(raw) : null;
const ratioBps = (raw:string) => /^\d+(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw)*100) : 0;
function Choice({options,value,onChange,placeholder,busy}: {options:Option[];value:string;onChange:(id:string)=>void;placeholder:string;busy:boolean}) {
  return <Picker mode="selector" value={Math.max(0,options.findIndex(o=>o.id===value))} range={options.map(x=>x.name)} disabled={busy||!options.length} onChange={e=>onChange(options[Number(e.detail.value)]?.id??"")}><View className="os-picker">{options.find(x=>x.id===value)?.name??placeholder}</View></Picker>;
}
function Field({label,value,onChange,busy,numeric=false}: {label:string;value:string;onChange:(value:string)=>void;busy:boolean;numeric?:boolean}) {
  return <View><Text className="os-label">{label}</Text><Input cursorSpacing={32} className="os-input" type={numeric?"digit":"text"} disabled={busy} value={value} onInput={e=>onChange(e.detail.value)}/></View>;
}
export default function ProductionPanel({data,context,busy,run,batchId,onBatchChange}:Props) {
  const [mode,setMode]=useState("roast");
  const [lines,setLines]=useState<Line[]>([{lot:"",location:"",grams:""}]);
  const [machine,setMachine]=useState("");
  const [profileId,setProfileId]=useState("");
  const [profileName,setProfileName]=useState("");
  const [country,setCountry]=useState("");
  const [region,setRegion]=useState("");
  const [process,setProcess]=useState("");
  const [variety,setVariety]=useState("");
  const [supplierId,setSupplierId]=useState("");
  const [supplierName,setSupplierName]=useState("");
  const [lotCode,setLotCode]=useState("");
  const [receivedAt,setReceivedAt]=useState("");
  const [newRecipeName,setNewRecipeName]=useState("");
  const [newRecipeMode,setNewRecipeMode]=useState("single_origin");
  const [productId,setProductId]=useState("");
  const [productName,setProductName]=useState("");
  const [planning,setPlanning] = useState(!data.tasks.length);
  const [qualityTab,setQualityTab] = useState("cup");
  const [inputId,setInputId]=useState("");
  const [ret,setRet]=useState("");
  const [output,setOutput]=useState("");
  const [lossReason,setLossReason]=useState("");
  const [note,setNote]=useState("");
  const [greenLot,setGreenLot]=useState("");
  const [greenLocation,setGreenLocation]=useState("");
  const [releaseQty,setReleaseQty]=useState("");
  const [roastLot,setRoastLot]=useState("");
  const [templateId,setTemplateId]=useState("");
  const [scores,setScores]=useState<Record<string,string>>({});
  const [decision,setDecision]=useState("");
  const [finishedId,setFinishedId]=useState("");
  const [recipeId,setRecipeId]=useState("");
  const [versionId,setVersionId]=useState("");
  const [label,setLabel]=useState("");
  const [baseWeight,setBaseWeight]=useState("1000");
  const [ratios,setRatios]=useState<Ratio[]>([{name:"",ratio:"100"}]);
  const [chosenLots,setChosenLots]=useState<Record<string,string>>({});
  const [costs,setCosts]=useState<Record<string,string>>({});
  const [target,setTarget]=useState("");
  const [bomId,setBomId]=useState("");
  const [bags,setBags]=useState("");
  const [goodBags,setGoodBags]=useState("");
  const [loss,setLoss]=useState("0");
  const [title,setTitle]=useState("");
  const [packLot,setPackLot]=useState("");
  const [packCost,setPackCost]=useState("");
  const write=context.canWrite&&!busy;
  const manager=context.role==="owner"||context.role==="manager";
  const batch=data.tasks.find(b=>b.id===batchId);
  const net=batch?.lines.reduce((acc,l)=>acc+l.issued-l.returned,0)??0;
  const returnLine=batch?.lines.find(l=>l.id===inputId);
  const template=data.templates.find(t=>t.id===templateId);
  const version=data.versions.find(v=>v.id===versionId);
  const bom=data.boms.find(b=>b.id===bomId);
  const released=data.stock.roasted.filter(l=>l.status==="released"&&l.onHand>0).map(l=>({id:l.id,name:l.code+"，"+weight(l.onHand)}));
  const pending=data.stock.finished.filter(l=>l.pending>0&&!l.demo).map(l=>({id:l.id,name:l.code+"，"+l.pending+" 袋待检"}));
  function send(operation:string,payload:Record<string,unknown>,summary:string){if(write)run({operation,...payload},summary);}
  function optionLotName(id:string){return data.options.lots.find(l=>l.id===id)?.name??id;}
  function optionLocationName(id:string){return data.options.locations.find(l=>l.id===id)?.name??id;}
  function changeLine(index:number,patch:Partial<Line>){setLines(old=>old.map((l,i)=>i===index?{...l,...patch}:l));}
  const planned = planOverview(lines, data.balances);
  const lossPreview = roastPreview(net, output);
  const scored = template?.attributes.filter(a => validScore(scores[a.key], a)).length ?? 0;
  const roasted = data.stock.roasted.find(lot=>lot.id===roastLot);
  const stages: Record<string,string> = {draft:"待领料",ready:"已就绪",roasting:"烘焙中",awaiting_review:"待复核"};
  function selectBatch(id: string) {
    onBatchChange(id); setInputId(""); setOutput(""); setRet(""); setLossReason("");
  }
  function resetCup() {
    setScores({}); setNote(""); setDecision("");
  }
  const tabs=[["roast","烘焙"],["quality","杯测质检"],["catalog","豆档案"],["recipe","配方版本"],["blend","后拼配"],["package","包装"]];
  return <View>
    <View className="os-tabs os-modules">{tabs.map(([id,name])=><View key={id} className={"os-tab "+(mode===id?"os-selected":"")} onClick={()=>{if(!busy){setMode(id);setVersionId("");setTitle("");setLossReason("");}}}><Text>{name}</Text></View>)}</View>
    {!context.canWrite?<Text className="os-sub">当前账号仅可查看，不可提交生产。</Text>:null}
    {mode==="catalog"?<View className="os-card">
      <Text className="os-heading">新增生豆批次</Text><Text className="os-sub">先建真实档案与供应商，再到「入库」录入实际克数及成本。</Text>
      <Choice options={[{id:"",name:"新建豆档案"},...data.profiles]} value={profileId} onChange={setProfileId} placeholder="选择豆档案" busy={!write||!manager}/>
      {!profileId?<View><Field label="生豆名称" value={profileName} onChange={setProfileName} busy={!write||!manager}/><Field label="产地国家" value={country} onChange={setCountry} busy={!write||!manager}/><Field label="产区（选填）" value={region} onChange={setRegion} busy={!write||!manager}/><Field label="处理法（选填）" value={process} onChange={setProcess} busy={!write||!manager}/><Field label="品种（选填）" value={variety} onChange={setVariety} busy={!write||!manager}/></View>:null}
      <Choice options={[{id:"",name:"新建供应商"},...data.suppliers]} value={supplierId} onChange={setSupplierId} placeholder="选择供应商" busy={!write||!manager}/>
      {!supplierId?<Field label="供应商名称" value={supplierName} onChange={setSupplierName} busy={!write||!manager}/>:null}
      <Field label="供应商批次编号" value={lotCode} onChange={setLotCode} busy={!write||!manager}/>
      <Picker mode="date" value={receivedAt} disabled={!write||!manager} onChange={e=>setReceivedAt(String(e.detail.value))}><View className="os-picker">{receivedAt||"到货日期（可选）"}</View></Picker>
      <Button className="os-primary" disabled={!write||!manager||!lotCode.trim()||(!profileId&&(!profileName.trim()||!country.trim()))||(!supplierId&&!supplierName.trim())} onClick={()=>send("createGreenLot",{profileId:profileId||undefined,profileName,originCountry:country,region,processMethod:process,variety,supplierId:supplierId||undefined,supplierName,lotCode,receivedDate:receivedAt||undefined},"创建生豆批次 "+lotCode+"（不增加库存）")}>创建批次档案</Button>
    </View>:null}
    {mode==="roast"?<View>
      <View className="run-selector">
        <Button className={"run-view" + (!planning ? " active" : "")} disabled={busy} onClick={()=>setPlanning(false)}>当前炉次 · {data.tasks.length}</Button>
        <Button className={"run-view" + (planning ? " active" : "")} disabled={busy} onClick={()=>setPlanning(true)}>＋ 新建炉次</Button>
      </View>
      {planning ? <View className="os-card roast-plan">
        <View className="os-head"><Text className="os-heading">计划投入</Text><Text className="os-amount">{weight(planned.grams)}</Text></View>
        <Text className="os-sub">按计划选择每个批次和库位；建单后到「领料」逐项称量过账。</Text>
        <Choice options={data.machines} value={machine} onChange={setMachine} placeholder="选择烘豆机（可选）" busy={!write}/>
        {lines.map((line,i)=><View className="os-detail" key={i}>
          <Text className="os-label">投入 {i + 1}</Text>
          <Choice options={data.options.lots} value={line.lot} onChange={lot=>changeLine(i,{lot,location:""})} placeholder="选择生豆批次" busy={!write}/>
          <Choice options={data.options.locations.filter(l=>data.balances.some(b=>b.lotId===line.lot&&b.locationId===l.id&&b.available>0)).map(l=>({id:l.id,name:l.name+"，可用 "+weight(data.balances.find(b=>b.lotId===line.lot&&b.locationId===l.id)?.available??0)}))} value={line.location} onChange={location=>changeLine(i,{location})} placeholder="选择有可用库存的库位" busy={!write}/>
          <Field label="计划克数" numeric value={line.grams} onChange={grams=>changeLine(i,{grams})} busy={!write}/>
          {planned.over[i] ? <Text className="queue-alert">该库位合计投入超过可用量，请调整。</Text> : null}
          {lines.length>1?<Button className="os-link" disabled={!write} onClick={()=>setLines(old=>old.filter((_,idx)=>idx!==i))}>移除此行</Button>:null}
        </View>)}
        <Button className="os-secondary" disabled={!write||lines.length>=30} onClick={()=>setLines(old=>[...old,{lot:"",location:"",grams:""}])}>增加生豆投入行</Button>
        <Button className="os-primary" disabled={!write||planned.over.some(Boolean)||!lines.every(l=>l.lot&&l.location&&parseGrams(l.grams))} onClick={()=>send("createRoast",{machineId:machine||undefined,lines:lines.map(l=>({greenBeanLotId:l.lot,locationId:l.location,plannedGrams:parseGrams(l.grams)}))}, "建立炉次草稿；不会扣库存")}>建立炉次</Button>
      </View> : <View className="os-card roast-live">
        <Text className="os-heading">选择炉次</Text>
        {!data.tasks.length ? <Text className="os-sub">暂无生产中的炉次，可新建烘焙计划。</Text> : null}
        <Choice options={data.tasks.map(b=>({id:b.id,name:b.code+" · "+(stages[b.status] ?? b.status)}))} value={batch?.id ?? ""} onChange={selectBatch} placeholder="请选择要操作的炉次" busy={busy}/>
        {batch?<View>
          <View className="run-board">
            <View className="os-head"><Text className="os-grow">{batch.code}</Text><Text>{stages[batch.status] ?? batch.status}</Text></View>
            <Text className="run-kicker">实际净领料</Text><Text className="run-mass">{net} g</Text>
            {batch.lines.map(l => <View key={l.id} className="run-line"><Text className="os-grow">{l.name} · {l.location}</Text><Text>{l.issued-l.returned} g</Text></View>)}
          </View>
          {batch.status==="draft"?<Text className="os-sub">请先切换「领料」，核对称量并过账。</Text>:null}
          {batch.status==="ready"?<Button className="os-primary" disabled={!write} onClick={()=>send("startRoast",{batchId},"开始烘焙："+batch.code)}>开始烘焙</Button>:null}
          {["roasting","awaiting_review"].includes(batch.status)?<View className="os-detail">
            <Text className="os-heading">烘焙事件</Text><Text className="os-sub">真实事件发生时点击记录；不能补造时间。历史曲线可在 Web 维护。</Text>
            <View className="event-grid">
              {events.map(([id,name],index) => {
                const recorded = batch.events.includes(id);
                return <Button key={id} className={"event-key" + (recorded ? " recorded" : "")} disabled={!write || recorded}
                  onClick={()=>send("roastEvent",{batchId,eventType:id},batch.code+"，现在记录"+name)}>
                  <Text className="event-name">{name}</Text><Text className="event-state">{recorded ? "✓ 已记录" : "0" + (index+1)}</Text>
                </Button>;
              })}
            </View>
            <Text className="os-heading">完成出豆</Text>
            <Text className="os-sub">实际投豆必须等于净领料 {net} g；多领先退回。</Text>
            <Field label="实测下豆重量（克）" numeric value={output} onChange={setOutput} busy={!write}/>
            {output ? lossPreview ? <View className="os-head loss-preview">
              <Text>失重 {lossPreview.grams} g</Text><Text className="os-amount">{lossPreview.percent}%</Text>
            </View> : <Text className="queue-alert">请填写不超过净领料量的正整数克重。</Text> : null}
            <Field label="失重原因（有失重必填）" value={lossReason} onChange={setLossReason} busy={!write}/>
            <Button className="os-primary" disabled={!write||!parseGrams(output)||Number(output)>net||(Number(output)<net&&!lossReason.trim())||!batch.events.includes("charge")||!batch.events.includes("drop")} onClick={()=>send("finishRoast",{batchId,actualInputGrams:net,dropOutputGrams:Number(output),lossReason,outputMeasurePoint:"drop_hot"},"生成待检熟豆 "+output+" g")}>完成并生成熟豆</Button>
          </View>:null}
          {["ready","roasting","awaiting_review"].includes(batch.status)?<View className="os-detail">
            <Text className="os-heading">退回未使用生豆</Text>
            <Choice options={batch.lines.filter(l=>l.issued>l.returned).map(l=>({id:l.id,name:l.name+"，可退 "+weight(l.issued-l.returned)}))} value={inputId} onChange={setInputId} placeholder="选择领料行" busy={!write}/>
            <Field label="实退克数" numeric value={ret} onChange={setRet} busy={!write}/>
            <Button className="os-secondary" disabled={!write||!returnLine||!parseGrams(ret)||Number(ret)>returnLine.issued-returnLine.returned} onClick={()=>send("returnRoast",{batchId,inputLineId:inputId,quantityGrams:Number(ret)},"退回 "+ret+" g 至原库位")}>确认退料</Button>
          </View>:null}
          {net===0?<Button className="os-link" disabled={!write} onClick={()=>send("cancelRoast",{batchId,notes:"小程序取消未消耗炉次"},"取消炉次 "+batch.code)}>取消无消耗炉次</Button>:null}
        </View>:null}
      </View>}
    </View>:null}
    {mode==="quality"?<View>
      <View className="run-selector">
        {[["cup","熟豆杯测"],["green","生豆放行"],["pack","成品放行"]].map(([key,label])=>
          <Button className={"run-view" + (qualityTab===key ? " active" : "")} key={key} disabled={busy} onClick={()=>setQualityTab(key)}>{label}</Button>)}
      </View>
      {qualityTab==="green" ? <View className="os-card">
        <Text className="os-heading">生豆待检放行</Text>
        <Choice options={data.options.lots.filter(l=>data.balances.some(b=>b.lotId===l.id&&b.pending>0))} value={greenLot} onChange={id=>{setGreenLot(id);setGreenLocation("");setReleaseQty("");}} placeholder="选择待检生豆" busy={!write}/>
        <Choice options={data.balances.filter(b=>b.lotId===greenLot&&b.pending>0).map(b=>({id:b.locationId,name:optionLocationName(b.locationId)+"，"+weight(b.pending)}))} value={greenLocation} onChange={id=>{setGreenLocation(id);setReleaseQty("");}} placeholder="选择待检仓位" busy={!write}/>
        <Field label="确认放行克数" numeric value={releaseQty} onChange={setReleaseQty} busy={!write}/>
        <Button className="os-primary" disabled={!write||!greenLot||!greenLocation||!parseGrams(releaseQty)} onClick={()=>send("releaseGreen",{greenBeanLotId:greenLot,locationId:greenLocation,quantityGrams:Number(releaseQty)},optionLotName(greenLot)+"，实际确认放行 "+releaseQty+" g")}>确认生豆放行</Button>
      </View> : null}
      {qualityTab==="cup" ? <View className="os-card cup-sheet">
        <View className="os-head"><Text className="os-heading">杯测记录</Text>
          {template ? <Text className="os-amount">{scored} / {template.attributes.length} 项</Text> : null}
        </View>
        <Text className="os-label">熟豆批次</Text>
        <Choice options={data.stock.roasted.map(l=>({id:l.id,name:l.code+" · "+(qualityLabels[l.status]??l.status)}))} value={roastLot}
          onChange={id=>{if(id!==roastLot){setRoastLot(id);resetCup();}}} placeholder="请选择熟豆批次" busy={!write}/>
        {!data.stock.roasted.length ? <Text className="os-sub">暂无熟豆批次，请先完成出豆。</Text> : null}
        <Text className="os-label">评分模板</Text>
        <Choice options={data.templates} value={templateId} onChange={id=>{if(id!==templateId){setTemplateId(id);resetCup();}}} placeholder="选择工作室杯测模板" busy={!write||!roasted}/>
        {!data.templates.length ? <Text className="os-sub">请在 Web OS 建立杯测模板后同步。</Text> : null}
        {template && roasted ? <View>
          <View className="cup-progress"><View className="cup-progress-fill" style={{width:(100*scored/(template.attributes.length||1))+"%"}} /></View>
          {template.attributes.map(a => {
            const raw=scores[a.key]??"";
            const set=(v:string)=>setScores(old=>({...old,[a.key]:v}));
            const invalid=!!raw && !validScore(raw,a);
            return <View className="cup-row" key={a.key}>
              <View className="os-head">
                <View className="os-grow"><Text className="cup-attribute">{a.labelZh}</Text>
                  <Text className="os-sub">{a.min}–{a.max} · 每格 {a.step}</Text>
                </View>
                <View className="cup-step">
                  <Button className="score-btn" aria-label={a.labelZh+"减分"} disabled={!write||invalid||!raw||Number(raw)<=a.min} onClick={()=>set(stepScore(raw,a,-1))}>−</Button>
                  <Input className="os-input score-input" type="digit" cursorSpacing={40} placeholder="—" disabled={!write} value={raw} onInput={e=>set(e.detail.value)} />
                  <Button className="score-btn" aria-label={a.labelZh+"加分"} disabled={!write||invalid||!!raw&&Number(raw)>=a.max} onClick={()=>set(stepScore(raw,a,1))}>＋</Button>
                </View>
              </View>
              {invalid ? <Text className="queue-alert">请按模板范围与步进填写。</Text> : null}
            </View>;
          })}
          <Field label="杯测备注" value={note} onChange={setNote} busy={!write}/>
          <Text className="os-label">质量结论</Text>
          <View className="cup-decisions">{decisions.map(d=><Button key={d.id}
            className={"decision-key" + (decision===d.id ? " selected" : "")}
            disabled={!write} onClick={()=>setDecision(d.id)}>{d.name}</Button>)}</View>
          <Text className="os-sub">{!decision ? "请按实际杯测结果选择结论。" : "确认提交后将更新该批次的质量状态。"}</Text>
          <Button className="os-primary" disabled={!write||!decision||!template.attributes.length||scored!==template.attributes.length}
            onClick={()=>send("cupRoast",{roastedLotId:roastLot,templateVersionId:templateId,decision,confirm:true,notes:note,scores:template.attributes.map(a=>({attributeKey:a.key,score:Number(scores[a.key])}))},
              roasted.code+" · "+template.name+" · "+scored+" 项，确认"+decisions.find(d=>d.id===decision)?.name)}>提交杯测及结论</Button>
        </View> : null}
      </View> : null}
      {qualityTab==="pack" ? <View className="os-card"><Text className="os-heading">包装成品放行</Text><Choice options={pending} value={finishedId} onChange={setFinishedId} placeholder="选择待检成品" busy={!write}/><Button className="os-primary" disabled={!write||!finishedId} onClick={()=>send("releaseFinished",{finishedLotId:finishedId,confirm:true},"确认整批待检包装成品合格放行")}>确认成品放行</Button></View> : null}
    </View>:null}
    {mode==="recipe"?<View><View className="os-card">
      <Text className="os-heading">新建配方主体</Text>
      <Choice options={[{id:"",name:"新建商品"},...data.products]} value={productId} onChange={setProductId} placeholder="关联商品" busy={!write||!manager}/>
      {!productId?<Field label="商品名称" value={productName} onChange={setProductName} busy={!write||!manager}/>:null}
      <Field label="配方名称" value={newRecipeName} onChange={setNewRecipeName} busy={!write||!manager}/>
      <Choice options={[{id:"single_origin",name:"单品"},{id:"pre_roast_blend",name:"烘焙前拼配"},{id:"post_roast_blend",name:"烘焙后拼配"}]} value={newRecipeMode} onChange={setNewRecipeMode} placeholder="选择配方类型" busy={!write||!manager}/>
      <Button className="os-primary" disabled={!write||!manager||!newRecipeName.trim()||(!productId&&!productName.trim())} onClick={()=>send("createRecipe",{productId:productId||undefined,productName,name:newRecipeName,mode:newRecipeMode},"创建配方 "+newRecipeName+"，之后请新建配方版本")}>创建配方</Button>
    </View><View className="os-card">
      <Text className="os-heading">新建配方版本</Text><Text className="os-sub">已发布版本不可在小程序覆盖。新建草稿，核对后发布。</Text>
      <Choice options={data.recipes.filter(r=>!r.demo&&["single_origin","pre_roast_blend","post_roast_blend"].includes(r.mode)).map(r=>({id:r.id,name:r.name}))} value={recipeId} onChange={setRecipeId} placeholder="选择已有配方" busy={!write||!manager}/>
      <Field label="版本名称" value={label} onChange={setLabel} busy={!write||!manager}/>
      <Field label="基准重量（克）" numeric value={baseWeight} onChange={setBaseWeight} busy={!write||!manager}/>
      {ratios.map((r,i)=><View className="os-detail" key={i}><Field label="原料名称" value={r.name} onChange={name=>setRatios(old=>old.map((x,idx)=>idx===i?{...x,name}:x))} busy={!write||!manager}/><Field label="比例（%）" numeric value={r.ratio} onChange={ratio=>setRatios(old=>old.map((x,idx)=>idx===i?{...x,ratio}:x))} busy={!write||!manager}/>{ratios.length>1?<Button className="os-link" disabled={!write||!manager} onClick={()=>setRatios(old=>old.filter((_,idx)=>idx!==i))}>移除此行</Button>:null}</View>)}
      <Text className="os-sub">比例合计 {(ratios.reduce((sum,r)=>sum+ratioBps(r.ratio),0)/100).toFixed(2)}%</Text>
      <Button className="os-secondary" disabled={!write||!manager||ratios.length>=30} onClick={()=>setRatios(old=>[...old,{name:"",ratio:""}])}>增加原料</Button>
      <Button className="os-primary" disabled={!write||!manager||!recipeId||!label.trim()||!parseGrams(baseWeight)||!ratios.every(r=>r.name.trim()&&ratioBps(r.ratio)>0)||ratios.reduce((sum,r)=>sum+ratioBps(r.ratio),0)!==10000} onClick={()=>send("createRecipeVersion",{recipeId,label,baseWeight:Number(baseWeight),lines:ratios.map(r=>({name:r.name,ratioBps:ratioBps(r.ratio)}))},"新建配方草稿 "+label)}>保存草稿</Button>
      {data.versions.filter(v=>!v.demo&&v.status==="draft").map(v=><View className="os-detail" key={v.id}><Text>{v.name}，{v.label}</Text>{v.lines.map(l=><Text className="os-sub" key={l.id}>{l.name}，{l.ratioBps/100}%</Text>)}<Button className="os-secondary" disabled={!write||!manager} onClick={()=>send("publishRecipeVersion",{versionId:v.id},"发布 "+v.name+"，"+v.label+"，旧版本保留")}>发布此版本</Button></View>)}
    </View></View>:null}
    {mode==="blend"?<View className="os-card">
      <Text className="os-heading">后拼配过账</Text><Text className="os-sub">严格按已发布配方扣减已放行熟豆。成本优先沿用真实账本；缺成本时填写实际分/克（1 分/克=10 元/kg）。</Text>
      <Choice options={data.versions.filter(v=>!v.demo&&v.status==="published"&&v.mode==="post_roast_blend").map(v=>({id:v.id,name:v.name+"，"+v.label}))} value={versionId} onChange={id=>{setVersionId(id);setChosenLots({});setCosts({});}} placeholder="选择已发布后拼配配方" busy={!write}/>
      <Field label="生产名称" value={title} onChange={setTitle} busy={!write}/>
      <Field label="目标克数" numeric value={target} onChange={setTarget} busy={!write}/>
      {version?.lines.map((l,i)=><View className="os-detail" key={l.id}><Text>{l.name}，{l.ratioBps/100}%{parseGrams(target)?"，"+(i===version.lines.length-1?Number(target)-version.lines.slice(0,i).reduce((sum,x)=>sum+Math.round(Number(target)*x.ratioBps/10000),0):Math.round(Number(target)*l.ratioBps/10000))+" g":""}</Text><Choice options={released} value={chosenLots[l.id]??""} onChange={id=>setChosenLots(old=>({...old,[l.id]:id}))} placeholder="选择该行熟豆批次" busy={!write}/><Field label="实际成本分/克（可留空使用账本）" numeric value={costs[l.id]??""} onChange={v=>setCosts(old=>({...old,[l.id]:v}))} busy={!write}/></View>)}
      <Button className="os-primary" disabled={!write||!version||!version.lines.length||!title.trim()||!parseGrams(target)||!version.lines.every(l=>chosenLots[l.id]&&(!costs[l.id]||integer(costs[l.id])!==null))||new Set(version?.lines.map(l=>chosenLots[l.id])).size!==version?.lines.length} onClick={()=>send("blend",{title,recipeVersionId:versionId,targetInputGrams:Number(target),lots:version?.lines.map(l=>({roastedLotId:chosenLots[l.id],unitCostPerGramMinor:costs[l.id]?Number(costs[l.id]):undefined}))},"按配方扣料并生成待检拼配熟豆 "+target+" g")}>确认拼配</Button>
    </View>:null}
    {mode==="package"?<View className="os-card">
      <Text className="os-heading">包装生产</Text><Text className="os-sub">按已配置包装 BOM 自动扣散豆及包材；生成待检成品。</Text>
      <Choice options={data.boms.map(b=>({id:b.id,name:b.name+"，"+b.netWeight+" g"}))} value={bomId} onChange={setBomId} placeholder="选择包装规格" busy={!write}/>
      <Choice options={released} value={packLot} onChange={setPackLot} placeholder="选择已放行熟豆批次" busy={!write}/>
      <Field label="生产名称" value={title} onChange={setTitle} busy={!write}/>
      <Field label="计划袋数" numeric value={bags} onChange={setBags} busy={!write}/>
      <Field label="实际合格袋数" numeric value={goodBags} onChange={setGoodBags} busy={!write}/>
      <Field label="实际损耗克数" numeric value={loss} onChange={setLoss} busy={!write}/>
      <Field label="损耗原因" value={lossReason} onChange={setLossReason} busy={!write}/>
      <Field label="熟豆实际成本分/克（可空）" numeric value={packCost} onChange={setPackCost} busy={!write}/>
      {bom&&parseGrams(goodBags)?<Text className="os-sub">合格产出 {Number(goodBags)*bom.netWeight} g，另计损耗 {loss||0} g，最大损耗 {Math.floor(Number(goodBags)*bom.netWeight*bom.lossBps/10000)} g</Text>:null}
      <Button className="os-primary" disabled={!write||!bom||!packLot||!title.trim()||!parseGrams(bags)||!parseGrams(goodBags)||Number(goodBags)>Number(bags)||integer(loss)===null||(Number(loss)>0&&!lossReason.trim())||(!!packCost&&integer(packCost)===null)} onClick={()=>send("package",{title,packagingBomId:bomId,roastedLotId:packLot,targetBags:Number(bags),goodBags:Number(goodBags),lossGrams:Number(loss),lossReason,roastedUnitCostPerGramMinor:packCost?Number(packCost):undefined},"包装 "+goodBags+" 袋；扣除实际熟豆和包材")}>确认包装过账</Button>
    </View>:null}
    <Text className="os-sub">包装 BOM、复杂配方、历史曲线、设备和冲销仍在完整 Web OS 管理。</Text>
  </View>;
}

