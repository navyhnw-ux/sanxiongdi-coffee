import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {execFileSync} from 'node:child_process';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {createGateway} from '../supabase/functions/mp-gateway/index.ts';
import assert from 'node:assert/strict';

// Run with Node's experimental TypeScript transform on a disposable RC stack.
// Creates a namespaced synthetic workspace which can be retained for review.
function localOrigin(name, fallback) {
 const url=new URL(process.env[name] ?? fallback);
 assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname), 'Use an isolated loopback stack.');
 return url.origin;
}
const origin=localOrigin('AUTH_V3_TEST_ORIGIN','http://127.0.0.1:3848');
const authOrigin=localOrigin('AUTH_V3_SUPABASE_ORIGIN','http://127.0.0.1:54336');
const container=process.env.AUTH_V3_TEST_PG_CONTAINER;
assert.ok(container?.startsWith('coffee-os-rc-'), 'Use an isolated coffee-os-rc-* PostgreSQL container.');
const screenshots=process.env.AUTH_V3_TEST_SCREENSHOTS;
if (screenshots) mkdirSync(screenshots,{recursive:true});
const shot=(page,name)=>screenshots && page.screenshot({path:join(screenshots,name),fullPage:true});
function tokenFile(name) {
 assert.ok(process.env[name], `Set ${name} to an isolated JWT file.`);
 return readFileSync(process.env[name],'utf8').trim();
}
const key=randomUUID();
const studio=randomUUID();
const email='v1-batch-'+key+'@example.test';
const password='Synthetic batch '+randomUUID()+' !A5';
const jwt=tokenFile('AUTH_V3_TEST_SERVICE_JWT_FILE');
const client=createClient(authOrigin,jwt,{auth:{persistSession:false}});
const testUser=await client.auth.admin.createUser({email,password,email_confirm:true});
assert.ok(testUser.data.user,testUser.error?.code);
const owner=testUser.data.user.id;
const sql=(input)=>execFileSync('docker',['exec','-i',container,'psql','-U','postgres','-XqAtv','ON_ERROR_STOP=1'],{input,encoding:'utf8'}).trim();
sql(`
insert into public.studios(id,name,created_by,data_owner_id) values ('${studio}', 'V1 正式流程隔离验收','${owner}','${owner}');
insert into public.studio_members(studio_id,user_id,role,status) values ('${studio}','${owner}','owner','active');
insert into private.studio_access_grants(studio_id,source,plan) values ('${studio}','internal','business');
insert into public.locations(id,studio_id,owner_id,code,name,is_default) values ('${key}','${studio}','${owner}','MAIN','验收主仓',true);
`);
const chromiumInstance=await chromium.launch({executablePath:process.env.AUTH_V3_TEST_CHROME});
try {
 const context=await chromiumInstance.newContext({viewport:{width:1440,height:1000}});
 const page=await context.newPage();
 page.setDefaultTimeout(60_000);
 page.setDefaultNavigationTimeout(90_000);
 await page.goto(origin+'/login');
 await page.getByLabel('邮箱',{exact:true}).fill(email);
 await page.getByLabel('密码',{exact:true}).fill(password);
 await page.getByRole('button',{name:'登录',exact:true}).click();
 await page.waitForURL(url=>url.pathname==='/');
 async function api(path, body, options={}){
  const res=await context.request.fetch(origin+path,{method:options.method??(body?'POST':'GET'),
    headers:{'content-type':'application/json',origin,...options.headers},...(body && {data:body})});
  const result={ status:res.status(), data:await res.json().catch(()=>null) };
  assert.ok(result.data?.ok,`${path} HTTP ${result.status} ${result.data?.error?.code??''} ${result.data?.error?.message??''}`);
  return result.data.value;
 }
 await api('/api/studio/active',{studioId:studio});
 const {lot}=await api('/api/green-bean-lots',{mode:'bundle',supplierName:'验收供应商',profileName:'V1 同批次生豆',originCountry:'Ethiopia',supplierLotCode:`GREEN-${key.slice(0,8)}`,processMethod:'水洗'});
 await api('/api/goods-receipts',{action:'draft_and_post',idempotencyKey:`recv-${key}`,lines:[{greenBeanLotId:lot.id,locationId:key,quantityGrams:10000,qualityStatus:'pending',unitCostPerGramMinor:10}]});
 await api('/api/inventory/release',{greenBeanLotId:lot.id,locationId:key,quantityGrams:10000,idempotencyKey:`rel-${key}`});
 await page.goto(origin+'/inventory');
 await shot(page,'v1-web-inventory.png');
 console.log('PASS Web HTTP green lot, receipt 10000 g and quality release');
 const tablet={headers:{'x-expected-studio-id':studio}};
 await page.setViewportSize({width:1194,height:834});
 await page.goto(origin+'/tablet/home');
 const {batch}=await api('/api/roast-batches',{plannedInputGrams:5000,lines:[{greenBeanLotId:lot.id,locationId:key,plannedGrams:5000}]},tablet);
 const prefix='/api/roast-batches/'+batch.id;
 await api(prefix+'/issue',{idempotencyKey:`issue-${key}`},tablet);
 await api(prefix+'/start',{},tablet);
 await api(prefix+'/weights',{actualInputGrams:5000,dropOutputGrams:4200,outputMeasurePoint:'drop_hot',lossReason:'水分散失'},tablet);
 await api(prefix+'/events',{eventType:'charge'},tablet);
 await api(prefix+'/events',{eventType:'drop'},tablet);
 const {roastedLot}=await api(prefix+'/finish',{},tablet);
 console.log('PASS iPad HTTP issue 5000 g, roasting events and 4200 g output');
 const cup=await api('/api/cupping-sessions',{roastedLotId:roastedLot.id,cupperName:'验收'},tablet);
 await api('/api/cupping-sessions/'+cup.id,{scores:[{attributeKey:'flavor',score:8}],observations:[]},{...tablet,method:'PATCH'});
 await api('/api/cupping-sessions/'+cup.id+'/submit',{qualityDecision:'released',confirmInventoryQualityChange:true},tablet);
 assert.equal(sql(`select quality_status from public.roasted_lots where studio_id='${studio}' and id='${roastedLot.id}'`),'released');
 console.log('PASS iPad cupping opens, scores and releases same roasted lot in actual PostgreSQL');
 await page.goto(origin+'/tablet/quality');
 await shot(page,'v1-ipad-quality.png');
 const product='product-'+key;
 const sku='sku-'+key;
 const recipe='recipe-'+key;
 const version='version-'+key;
 const bom='bom-'+key;
 const customer='customer-'+key;
 sql(`
 insert into public.products(id,studio_id,owner_id,code,name) values ('${product}','${studio}','${owner}','RC','V1 验收咖啡');
 insert into public.skus(id,product_id,studio_id,owner_id,code,name,net_weight_grams) values ('${sku}','${product}','${studio}','${owner}','RC-227','227克',227);
 insert into public.recipes(id,studio_id,owner_id,product_id,code,name,production_mode) values ('${recipe}','${studio}','${owner}','${product}','RC','验收包装','single_origin');
 insert into public.recipe_versions(id,studio_id,recipe_id,version_label,status,base_weight_grams) values ('${version}','${studio}','${recipe}','V1','published',227);
 insert into public.packaging_boms(id,studio_id,owner_id,recipe_version_id,sku_id,net_weight_grams) values ('${bom}','${studio}','${owner}','${version}','${sku}',227);
 insert into public.customers(id,studio_id,owner_id,code,name) values ('${customer}','${studio}','${owner}','POS','现场验收顾客');
 `);
 const packaging=await api('/api/production-runs/packaging',{packagingBomId:bom,roastedLotId:roastedLot.id,title:'V1 验收包装',targetBags:4,goodBags:4,roastedUnitCostPerGramMinor:10,idempotencyKey:`pack-${key}`},tablet);
 const finished=packaging.outputs[0].finishedLotId;
 assert.ok(finished);
 await page.goto(origin+'/tablet/packaging/'+finished);
 const release=page.getByRole('button',{name:'质检放行 4 袋'});
 await release.waitFor();
 const releasing=page.waitForResponse(resp=>resp.url().endsWith('/release') && resp.request().method()==='POST');
 await release.click();
 assert.equal((await releasing).status(),200);
 await release.waitFor({state:'hidden'});
 assert.equal(sql(`select released_bags from public.finished_lots where studio_id='${studio}' and id='${finished}'`),'4');
 console.log('PASS real packaging wrote four pending bags, UI quality release posted four bags');
 const counter='/api/tablet/counter';
 const configure={headers:{...tablet.headers,'idempotency-key':`pos-${key}`}};
 const input={customerId:customer,notes:'V1 合成称重，手动录入 227 g，收款待确认。',items:[{skuId:sku,quantityBags:1,unitPriceMinor:5800}]};
 const {order}=await api(counter+'/orders',input,configure);
 const retry=await api(counter+'/orders',input,configure);
 assert.equal(retry.order.id,order.id);
 await api(counter+'/orders/'+order.id+'/confirm',{},tablet);
 const details=await api('/api/orders/'+order.id,null,tablet);
 const line={orderItemId:details.items[0].id,finishedLotId:finished,quantityBags:1};
 const reservation=await api(counter+'/orders/'+order.id+'/reserve',{...line,idempotencyKey:`res-${key}`},tablet);
 const shipment={orderId:order.id,idempotencyKey:`ship-${key}`,lines:[{...line,reservationId:reservation.reservationId}]};
 const firstShip=await api(counter+'/shipments',shipment,tablet);
 const retryShip=await api(counter+'/shipments',shipment,tablet);
 assert.equal(firstShip.shipmentId,retryShip.shipmentId);
 assert.equal(sql(`select on_hand_bags||':'||released_bags||':'||reserved_bags from public.finished_lots where studio_id='${studio}' and id='${finished}'`),'3:3:0');
 await page.goto(origin+'/commerce/orders');
 await shot(page,'v1-web-orders.png');
 console.log('PASS iPad scoped POS idempotent order and shipment, Web order ledger, three bags remain');
 console.log(JSON.stringify({studio,owner,finished,product,sku}));

 const store='rc-store-'+key;
 const menu='v1-menu-'+key;
 const buyer='buyer-'+key;
 const session='mps_'+randomBytes(24).toString('base64url');
 const digest=value=>createHash('sha256').update(value).digest('hex');
 sql(`
 insert into public.mp_storefronts(id,studio_id,owner_id,slug) values ('${store}','${studio}','${owner}','${store}');
 insert into public.mp_official_menu_skus(mp_sku_id,mp_product_id,product_name,sku_name,net_weight_grams,unit_label,price_minor,active)
 values ('${menu}','rock_blend_1','岩石拼配一号','227克',227,'袋',4580,true)
  ;
 insert into public.mp_catalog_skus(id,storefront_id,mp_sku_id,product_id,internal_sku_id,product_name_snapshot,sku_name_snapshot,net_weight_grams,unit_label,price_minor,enabled)
 values ('map-${key}','${store}','${menu}','${product}','${sku}','V1 验收咖啡','227克',227,'袋',4580,true);
 insert into public.mp_customer_accounts(id,studio_id,owner_id,storefront_id,wx_openid) values ('${buyer}','${studio}','${owner}','${store}','${buyer}');
 insert into public.mp_customer_sessions(token_hash,refresh_hash,account_id,studio_id,owner_id,storefront_id,expires_at,refresh_expires_at)
 values ('${digest(session)}','${digest(key)}','${buyer}','${studio}','${owner}','${store}',now()+interval '10 minutes',now()+interval '10 minutes');
 `);
 const settings={SUPABASE_URL:'https://real-postgrest-fixture.invalid',SUPABASE_SECRET_KEYS:'{"default":"sb_secret_isolated_fixture_only"}',
   MP_WECHAT_STOREFRONT_ID:store,SUPABASE_PUBLISHABLE_KEYS:'{"default":"sb_publishable_isolated_fixture_only"}'};
 const edge=createGateway(name=>settings[name],async (input,init)=>{
  const url=new URL(input);
  assert.equal(url.origin,settings.SUPABASE_URL);
  const headers=new Headers(init?.headers);
  headers.delete('apikey');
  if(url.pathname.startsWith('/rest/v1/')) headers.set('Authorization','Bearer '+jwt);
  return fetch(authOrigin+url.pathname+url.search,{...init,headers});
 });
 const anon=tokenFile('AUTH_V3_ANON_JWT_FILE');
 const actor=createClient(authOrigin,anon,{auth:{persistSession:false}});
 const sign=await actor.auth.signInWithPassword({email,password});
 assert.ok(sign.data.session);
 const operator=sign.data.session.access_token;
 async function mp(route,body,idempotency,actor=session,allowFailure=false) {
  const headers=new Headers({authorization:'Bearer '+actor,'content-type':'application/json'});
  if(idempotency)headers.set('idempotency-key',idempotency);
  const response=await edge(new Request('https://review.invalid/mp-gateway'+route,{method:body?'POST':'GET',headers,...(body&&{body:JSON.stringify(body)})}));
  const data=await response.json();
  if(allowFailure)return {status:response.status,code:data.error?.code};
  assert.ok(data.ok,`${route}: ${response.status} ${data.error?.code??''}`);
  return data.value;
 }
 const address=await mp('/addresses?storefront='+store,{name:'合成买家',phone:'13800138000',province:'上海市',city:'上海市',district:'徐汇区',detail:'测试地址'},'addr-'+key);
 const addressId=address.address.id;
 const cart={addressId,items:[{skuId:menu,quantity:2}],expectedTotalMinor:9160};
 const mpOrderPath='/orders?storefront='+store;
 // This released demonstration lot must never subsidize real checkout.
 sql(`insert into public.finished_lots(id,studio_id,owner_id,sku_id,lot_code,quality_status,on_hand_bags,released_bags,is_demo)
      values ('demo-${key}','${studio}','${owner}','${sku}','DEMO','released',100,100,true);`);
 const stockDenied=await mp(mpOrderPath,{...cart,items:[{skuId:menu,quantity:4}],expectedTotalMinor:18320},'stock-'+key,session,true);
 assert.equal(stockDenied.code,'INSUFFICIENT_STOCK');
 assert.equal(sql(`select reserved_bags from public.finished_lots where id='demo-${key}' and studio_id='${studio}'`),'0');
 console.log('PASS checkout excludes 100 demo bags from saleable stock.');
 const consumerOrder=await mp(mpOrderPath,cart,'order-'+key);
 const replay=await mp(mpOrderPath,cart,'order-'+key);
 assert.equal(consumerOrder.order.id,replay.order.id);
 assert.equal(consumerOrder.order.paymentStatus,'offline_pending');
 const onlineOrder='/merchant/orders/'+consumerOrder.order.id;
 await mp(onlineOrder+'/progress?workspace='+studio,{stage:'已接单'},null,operator);
 const delivery={carrierName:'合成承运商',trackingNumber:'RC-'+key.slice(0,8)};
 const shipped=await mp(onlineOrder+'/ship?workspace='+studio,delivery,'send-'+key,operator);
 const shippedAgain=await mp(onlineOrder+'/ship?workspace='+studio,delivery,'send-'+key,operator);
 assert.equal(shipped.shipmentId,shippedAgain.shipmentId);
 assert.equal(sql(`select on_hand_bags||':'||released_bags||':'||reserved_bags from public.finished_lots where studio_id='${studio}' and id='${finished}'`),'1:1:0');
 console.log('PASS actual WeChat Edge handler with local PostgreSQL, shortage, order/fulfillment replay, one bag remains. Consumer identity seeded; no real WeChat or payment.');

 if (process.env.RC_TEST_LAST_BAG === '1') {
  const lastOrder = (await api(counter+'/orders',input,{headers:{...tablet.headers,'idempotency-key':`last-${key}`}})).order;
  await api(counter+'/orders/'+lastOrder.id+'/confirm',{},tablet);
  const lastLine=(await api('/api/orders/'+lastOrder.id,null,tablet)).items[0];
  const reservePath=counter+'/orders/'+lastOrder.id+'/reserve';
  const reserveInput={orderItemId:lastLine.id,finishedLotId:finished,quantityBags:1,idempotencyKey:`last-res-${key}`};
  const oneBag={...cart,items:[{skuId:menu,quantity:1}],expectedTotalMinor:4580};
  async function reserve() {
   const response=await context.request.post(origin+reservePath,{
    headers:{origin,...tablet.headers},data:reserveInput,
   });
   const body=await response.json();
   return {status:response.status(),body};
  }
  const balance=()=>sql(`select on_hand_bags||':'||released_bags||':'||reserved_bags from public.finished_lots where studio_id='${studio}' and id='${finished}'`);
  const available=()=>assert.equal(balance(),'1:1:0');
  const reserved=()=>assert.equal(balance(),'1:1:1');
  async function assertConsistent() {
   assert.equal(sql(`
    select l.reserved_bags = coalesce((select sum(quantity_bags-fulfilled_bags)
      from public.finished_lot_reservations where studio_id=l.studio_id and finished_lot_id=l.id and status='active'),0)
      + coalesce((select sum(quantity_bags-fulfilled_bags) from public.mp_order_reservations
      where studio_id=l.studio_id and finished_lot_id=l.id and status in ('active','partially_fulfilled')),0)
      from public.finished_lots l where l.studio_id='${studio}' and l.id='${finished}'
   `),'t');
   assert.equal(sql(`select balance_after_on_hand||':'||balance_after_reserved from public.finished_lot_movements
     where studio_id='${studio}' and finished_lot_id='${finished}' order by created_at desc limit 1`),
     balance().split(':').filter((_,i)=>i!==1).join(':'));
  }

  available();
  const mpKey=`last-mp-${key}`;
  const [ipad, wechat]=await Promise.all([reserve(),mp(mpOrderPath,oneBag,mpKey,session,true)]);
  assert.equal(Number(ipad.body.ok)+Number(wechat.status===201),1);
  assert.equal(ipad.body.ok ? wechat.code : ipad.body.error.code,'INSUFFICIENT_STOCK');
  reserved();
  await assertConsistent();
  console.log(`PASS actual iPad HTTP vs WeChat Edge: ${ipad.body.ok?'iPad':'WeChat'} won the last bag, one reservation and no oversell.`);

  async function cancelMp(id, suffix) {
   const path='/orders/'+id+'/cancel?storefront='+store;
   await mp(path,{},'cancel-'+suffix+'-'+key);
   await mp(path,{},'cancel-'+suffix+'-'+key);
   available();
   await assertConsistent();
  }
  if (!ipad.body.ok) {
   const winner=await mp(mpOrderPath,oneBag,mpKey);
   await cancelMp(winner.order.id,'race');
  }
  const stored=await reserve();
  assert.equal(stored.body.ok,true);
  assert.equal((await reserve()).body.value.reservationId,stored.body.value.reservationId);
  reserved();
  await api('/api/orders/'+lastOrder.id+'/cancel',{},tablet);
  const duplicateCancel=await context.request.post(origin+'/api/orders/'+lastOrder.id+'/cancel',{headers:{origin,...tablet.headers},data:{}});
  assert.equal((await duplicateCancel.json()).error.code,'CONFLICT');
  available();
  await assertConsistent();
  const buyerOrder=await mp(mpOrderPath,oneBag,'after-pos-'+key);
  reserved();
  await cancelMp(buyerOrder.order.id,'after-pos');
  console.log('PASS duplicates and both cancellations: the original reservation IDs are reused, stock returns to 1:1:0, movements and active reservations reconcile.');
 }

 // Verify that both channels reconcile against this exact packaged lot.
 const period=sql("select date_trunc('month',statement_timestamp() at time zone 'Asia/Shanghai')::date");
 const report=await actor.rpc("shipment_margin_v12",{p_studio_id:studio,p_month:period});
 assert.equal(report.error,null);
 const {bags,amount,cost,margin,rows}=report.data;
 assert.deepEqual({bags,amount,cost,margin},{bags:3,amount:"14960",cost:"6810",margin:"8150"});
 assert.equal(rows.length,2);
 assert.ok(rows.every(row=>row.id===finished));
 assert.deepEqual(rows.map(row=>row.channel).sort(),["studio","wechat"]);
 await page.goto(origin+"/commerce/margin?month="+period.slice(0,7));
 await page.getByText("¥81.50",{exact:true}).waitFor({timeout:10000});
 await shot(page,"web-margin.png");
 console.log("PASS mixed-channel shipment margin before returns: 14960 - 6810 = 8150 minor; only three shipped bags.");
 const publication=await mp("/merchant/trace/"+finished+"?workspace="+studio,{reviewed:true},null,operator);
 assert.ok(publication.code && publication.lotCode);
 const publicPath="https://review.invalid/mp-gateway/trace/"+publication.code+"?storefront="+store;
 const response=await edge(new Request(publicPath));
 assert.equal(response.status,200);
 const {value}=await response.json();
 assert.equal(value.lotCode,publication.lotCode);
 assert.equal(value.productName,"岩石拼配一号");
 assert.deepEqual(Object.keys(value).sort(),["events","lotCode","packedAt","productName"]);
 assert.equal(value.events[0].stage,"packed");
 assert.ok(value.events.every(event=>Object.keys(event).every(field=>["stage","title","occurredAt"].includes(field))));
 const revoked=await edge(new Request("https://review.invalid/mp-gateway/merchant/trace/"+finished+"?workspace="+studio,
   {method:"DELETE",headers:{authorization:"Bearer "+operator}}));
 assert.equal(revoked.status,200);
 assert.equal((await edge(new Request(publicPath))).status,404);
 console.log("PASS same-lot trace published, anonymous consumer projection allowlisted, revoked code rejected.");
} finally {
 await chromiumInstance.close();
}
