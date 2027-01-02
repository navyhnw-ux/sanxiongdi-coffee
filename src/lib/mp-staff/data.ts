import type { SupabaseClient } from "@supabase/supabase-js";
import { calculateBlendIngredientPlan, type IngredientKind } from "@/domain/recipe";
import { StaffError } from "./auth";

// Select only fields required by the mobile workflow. Each query is tenant-filtered,
// stable-ordered and bounded: never silently present a truncated ledger as complete.
async function rows<T>(client: SupabaseClient, studioId: string, table: string, columns: string, filter?: [string, string]): Promise<T[]> {
  const result: T[] = [];
  const size = 200;
  for (let offset = 0; offset < 10000; offset += size) {
    let query = client.from(table).select(columns).eq("studio_id", studioId);
    if (filter) query = query.eq(filter[0], filter[1]);
    const { data, error } = await query.order("id").range(offset, offset + size - 1);
    if (error || !data) throw new StaffError("QUERY_FAILED", "无法读取完整台账，请重试。", 503);
    result.push(...(data as unknown as T[]));
    if (data.length < size) return result;
  }
  throw new StaffError("TOO_MANY_ROWS", "数据量超过轻量端上限，请使用 Web OS。", 422);
}

type Lot = { id: string; profile_id: string; supplier_id: string; supplier_lot_code: string; received_date: string | null };
type Profile = { id: string; name: string; origin_country: string; region: string | null; process_method: string | null; variety: string | null };
type Named = { id: string; name: string };
type Balance = { green_bean_lot_id: string; location_id: string; on_hand_grams: number; released_qty: number; reserved_qty: number; pending_qty: number; rejected_qty: number; quarantined_qty: number };
type RoastLot = { id: string; roast_batch_id: string; lot_code: string; quality_status: string; on_hand_grams: number; created_at: string };
type RoastBatch = { id: string; batch_code: string; status: string };
type Finished = { id: string; is_demo: boolean; sku_id: string; lot_code: string; quality_status: string; on_hand_bags: number; released_bags: number; reserved_bags: number; pending_bags: number; quarantined_bags: number; rejected_bags: number; created_at: string };
type Sku = Named & { net_weight_grams: number; code: string };
type Recipe = { id: string; is_demo: boolean; name: string; code: string; production_mode: string };
type Version = { id: string; recipe_id: string; version_label: string; status: string; base_weight_grams: number; ratio_tolerance_bps: number; created_at: string };
type Ingredient = { id: string; recipe_version_id: string; line_no: number; display_name: string; ingredient_kind: IngredientKind; target_ratio_bps: number };
type Receipt = { id: string; document_type: string; status: string; created_at: string; notes: string | null };
type ReceiptLine = { document_id: string; green_bean_lot_id: string; location_id: string; quantity_grams: number; quality_status: string };

function index<T extends { id: string }>(values: T[]) {
  return new Map(values.map(value => [value.id, value]));
}

function group<T>(values: T[], key: (value: T) => string) {
  const grouped = new Map<string, T[]>();
  for (const value of values) {
    const id = key(value);
    const current = grouped.get(id);
    if (current) current.push(value);
    else grouped.set(id, [value]);
  }
  return grouped;
}

export function greenBalance(balance: Pick<Balance, "on_hand_grams" | "released_qty" | "reserved_qty" | "pending_qty" | "rejected_qty" | "quarantined_qty">) {
  return {
    onHand: balance.on_hand_grams, available: Math.max(0, balance.released_qty - balance.reserved_qty),
    released: balance.released_qty, reserved: balance.reserved_qty,
    pending: balance.pending_qty, rejected: balance.rejected_qty, quarantined: balance.quarantined_qty,
  };
}

export async function readGreen(client: SupabaseClient, studioId: string) {
  const [lots, profiles, suppliers, balances, locations] = await Promise.all([
    rows<Lot>(client, studioId, "green_bean_lots", "id,profile_id,supplier_id,supplier_lot_code,received_date"),
    rows<Profile>(client, studioId, "green_bean_profiles", "id,name,origin_country,region,process_method,variety"),
    rows<Named>(client, studioId, "suppliers", "id,name"),
    rows<Balance>(client, studioId, "inventory_balances", "id,green_bean_lot_id,location_id,on_hand_grams,released_qty,reserved_qty,pending_qty,rejected_qty,quarantined_qty"),
    rows<Named>(client, studioId, "locations", "id,name"),
  ]);
  const profileById = index(profiles), supplierById = index(suppliers), locationById = index(locations);
  const byLot = group(balances, x => x.green_bean_lot_id);
  return lots.map(lot => {
    const profile = profileById.get(lot.profile_id);
    const stock = (byLot.get(lot.id) ?? []).map(b => ({
      location: locationById.get(b.location_id)?.name ?? "未知库位", ...greenBalance(b),
    }));
    const totals = stock.reduce((sum, row) => ({
      onHand: sum.onHand + row.onHand, available: sum.available + row.available,
      reserved: sum.reserved + row.reserved, pending: sum.pending + row.pending,
      rejected: sum.rejected + row.rejected, quarantined: sum.quarantined + row.quarantined,
    }), { onHand: 0, available: 0, reserved: 0, pending: 0, rejected: 0, quarantined: 0 });
    return {
      id: lot.id, code: lot.supplier_lot_code, name: profile?.name ?? "未命名批次",
      origin: [profile?.origin_country, profile?.region].filter(Boolean).join(" · "),
      process: profile?.process_method ?? null, variety: profile?.variety ?? null,
      supplier: supplierById.get(lot.supplier_id)?.name ?? null, receivedDate: lot.received_date,
      ...totals, locations: stock,
    };
  }).sort((a, b) => (b.receivedDate ?? "").localeCompare(a.receivedDate ?? "") || a.code.localeCompare(b.code));
}

export async function readBulkGrams(client: SupabaseClient, studioId: string) {
  const lots = await rows<Pick<RoastLot, "on_hand_grams">>(client, studioId, "roasted_lots", "id,on_hand_grams");
  return lots.reduce((total, lot) => total + lot.on_hand_grams, 0);
}

export async function readRoasted(client: SupabaseClient, studioId: string) {
  const [lots, batches, finished, skus] = await Promise.all([
    rows<RoastLot>(client, studioId, "roasted_lots", "id,roast_batch_id,lot_code,quality_status,on_hand_grams,created_at"),
    rows<RoastBatch>(client, studioId, "roast_batches", "id,batch_code,status"),
    rows<Finished>(client, studioId, "finished_lots", "id,sku_id,lot_code,quality_status,on_hand_bags,released_bags,reserved_bags,pending_bags,quarantined_bags,rejected_bags,created_at,is_demo"),
    rows<Sku>(client, studioId, "skus", "id,name,code,net_weight_grams"),
  ]);
  const batchById = index(batches), skuById = index(skus);
  return {
    roasted: lots.map(lot => ({
      id: lot.id, code: lot.lot_code, batch: batchById.get(lot.roast_batch_id)?.batch_code ?? null,
      status: lot.quality_status, onHand: lot.on_hand_grams, createdAt: lot.created_at,
    })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    finished: finished.map(lot => ({
      id: lot.id, code: lot.lot_code, name: skuById.get(lot.sku_id)?.name ?? "未命名规格",
      netWeight: skuById.get(lot.sku_id)?.net_weight_grams ?? null, status: lot.quality_status, demo: lot.is_demo,
      onHand: lot.on_hand_bags, available: Math.max(0, lot.released_bags - lot.reserved_bags),
      reserved: lot.reserved_bags, pending: lot.pending_bags,
      rejected: lot.rejected_bags, quarantined: lot.quarantined_bags, createdAt: lot.created_at,
    })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export async function readRecipes(client: SupabaseClient, studioId: string) {
  const [recipes, versions] = await Promise.all([
    rows<Recipe>(client, studioId, "recipes", "id,name,code,production_mode,is_demo"),
    rows<Version>(client, studioId, "recipe_versions", "id,recipe_id,version_label,status,base_weight_grams,ratio_tolerance_bps,created_at"),
  ]);
  const byRecipe = group(versions, v => v.recipe_id);
  return recipes.map(recipe => ({
    id: recipe.id, name: recipe.name, code: recipe.code, mode: recipe.production_mode, demo: recipe.is_demo,
    versions: (byRecipe.get(recipe.id) ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(v => ({
      id: v.id, label: v.version_label, status: v.status, baseWeight: v.base_weight_grams,
    })),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

async function versionDetail(client: SupabaseClient, studioId: string, versionId: string) {
  const [versions, ingredients] = await Promise.all([
    rows<Version>(client, studioId, "recipe_versions", "id,recipe_id,version_label,status,base_weight_grams,ratio_tolerance_bps,created_at", ["id", versionId]),
    rows<Ingredient>(client, studioId, "recipe_ingredients", "id,recipe_version_id,line_no,display_name,ingredient_kind,target_ratio_bps", ["recipe_version_id", versionId]),
  ]);
  const version = versions[0];
  if (!version) throw new StaffError("NOT_FOUND", "配方版本不存在或不可访问。", 404);
  const recipes = await rows<Recipe>(client, studioId, "recipes", "id,name,code,production_mode,is_demo", ["id", version.recipe_id]);
  if (!recipes[0]) throw new StaffError("NOT_FOUND", "配方不存在或不可访问。", 404);
  return { version, recipe: recipes[0], ingredients: ingredients.sort((a,b) => a.line_no - b.line_no) };
}

export async function readVersion(client: SupabaseClient, studioId: string, versionId: string) {
  const { version, recipe, ingredients } = await versionDetail(client, studioId, versionId);
  return {
    id: version.id, recipeId: recipe.id, name: recipe.name, mode: recipe.production_mode,
    label: version.version_label, status: version.status, baseWeight: version.base_weight_grams, demo: recipe.is_demo,
    ingredients: ingredients.map(i => ({ id: i.id, name: i.display_name, kind: i.ingredient_kind, ratioBps: i.target_ratio_bps })),
  };
}

export function planBasis(mode: string, kinds: IngredientKind[]) {
  if ((mode === "single_origin" || mode === "pre_roast_blend") && kinds.length && kinds.every(k => k === "green_lot")) return "生豆";
  if (mode === "post_roast_blend" && kinds.length && kinds.every(k => k === "roasted_lot")) return "熟豆";
  throw new StaffError("INVALID_INPUT", "此配方需要在 Web OS 中完成配料，不能混用生豆、熟豆或包装单位。", 400);
}

export async function planVersion(client: SupabaseClient, studioId: string, versionId: string, grams: number) {
  const { version, recipe, ingredients } = await versionDetail(client, studioId, versionId);
  if (version.status !== "published") throw new StaffError("INVALID_INPUT", "只有已发布的配方可以用于配料计算。", 400);
  if (!Number.isSafeInteger(grams) || grams <= 0 || grams > 10000000) {
    throw new StaffError("INVALID_INPUT", "请输入 1 至 10,000,000 的整数克数。", 400);
  }
  const basis = planBasis(recipe.production_mode, ingredients.map(i => i.ingredient_kind));
  const plan = calculateBlendIngredientPlan(grams, ingredients.map(i => ({
    lineNo: i.line_no, name: i.display_name, ingredientKind: i.ingredient_kind, targetRatioBps: i.target_ratio_bps,
  })), version.ratio_tolerance_bps);
  if (!plan.ok) throw new StaffError(plan.error.code, plan.error.message, 400);
  return { versionId: version.id, basis, grams, lines: plan.value };
}

export async function readReceipts(client: SupabaseClient, studioId: string) {
  const drafts = (await rows<Receipt>(client, studioId, "inventory_documents", "id,document_type,status,created_at,notes", ["status", "draft"]))
    .filter(d => d.document_type === "goods_receipt");
  if (!drafts.length) return [];
  const [lines, lots, locations] = await Promise.all([
    rows<ReceiptLine>(client, studioId, "inventory_document_lines", "id,document_id,green_bean_lot_id,location_id,quantity_grams,quality_status"),
    rows<Lot>(client, studioId, "green_bean_lots", "id,profile_id,supplier_id,supplier_lot_code,received_date"),
    rows<Named>(client, studioId, "locations", "id,name"),
  ]);
  const lotById = index(lots), locationById = index(locations), byDoc = group(lines, l => l.document_id);
  return drafts.map(d => ({
    id: d.id, createdAt: d.created_at, notes: d.notes,
    lines: (byDoc.get(d.id) ?? []).map(l => ({
      lot: lotById.get(l.green_bean_lot_id)?.supplier_lot_code ?? "未知批次",
      location: locationById.get(l.location_id)?.name ?? "未知库位",
      grams: l.quantity_grams, quality: l.quality_status,
    })),
  })).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readReceiptOptions(client: SupabaseClient, studioId: string) {
  const [lots, profiles, locations] = await Promise.all([
    rows<Lot>(client, studioId, "green_bean_lots", "id,profile_id,supplier_id,supplier_lot_code,received_date"),
    rows<Profile>(client, studioId, "green_bean_profiles", "id,name,origin_country,region,process_method,variety"),
    rows<Named>(client, studioId, "locations", "id,name"),
  ]);
  const names = index(profiles);
  return {
    lots: lots.map(lot => ({ id: lot.id, name: `${names.get(lot.profile_id)?.name ?? "未命名"} · ${lot.supplier_lot_code}` })),
    locations,
  };
}

type TaskInput = { id: string; roast_batch_id: string; green_bean_lot_id: string; location_id: string; planned_grams: number; issued_grams: number; returned_grams: number; issue_document_id: string | null };
export async function readRoastTasks(client: SupabaseClient, studioId: string) {
  const [drafts, ready, roasting, review, inputs, lots, locations, profiles, events] = await Promise.all([
    rows<RoastBatch>(client, studioId, "roast_batches", "id,batch_code,status", ["status", "draft"]),
    rows<RoastBatch>(client, studioId, "roast_batches", "id,batch_code,status", ["status", "ready"]),
    rows<RoastBatch>(client, studioId, "roast_batches", "id,batch_code,status", ["status", "roasting"]),
    rows<RoastBatch>(client, studioId, "roast_batches", "id,batch_code,status", ["status", "awaiting_review"]),
    rows<TaskInput>(client, studioId, "roast_batch_inputs", "id,roast_batch_id,green_bean_lot_id,location_id,planned_grams,issued_grams,returned_grams,issue_document_id"),
    rows<Lot>(client, studioId, "green_bean_lots", "id,profile_id,supplier_id,supplier_lot_code,received_date"),
    rows<Named>(client, studioId, "locations", "id,name"),
    rows<Profile>(client, studioId, "green_bean_profiles", "id,name,origin_country,region,process_method,variety"),
    rows<{id:string;roast_batch_id:string;event_type:string}>(client, studioId, "roast_batch_events", "id,roast_batch_id,event_type"),
  ]);
  const byBatch = group(inputs, input => input.roast_batch_id), byLot = index(lots), byLocation = index(locations), byProfile = index(profiles);
  return [...drafts, ...ready, ...roasting, ...review].map(batch => ({
    id: batch.id, code: batch.batch_code, status: batch.status, events: events.filter(e => e.roast_batch_id === batch.id).map(e => e.event_type),
    lines: (byBatch.get(batch.id) ?? []).map(line => {
      const lot = byLot.get(line.green_bean_lot_id), location = byLocation.get(line.location_id);
      return { id: line.id, name: lot ? `${byProfile.get(lot.profile_id)?.name ?? "未命名"} · ${lot.supplier_lot_code}` : "未知批次",
        location: location?.name ?? "未知库位", grams: line.planned_grams, issued: line.issued_grams, returned: line.returned_grams,
        valid: !!lot && !!location && !line.issue_document_id && line.issued_grams === 0 };
    }),
  }));
}

export async function readProductionWorkspace(client: SupabaseClient, studioId: string) {
  const [stock, tasks, options, balances, recipes, ingredients, boms, skus, templates, templateVersions, machines, profiles, localSuppliers, products] = await Promise.all([
    readRoasted(client, studioId), readRoastTasks(client, studioId), readReceiptOptions(client, studioId),
    rows<Balance>(client, studioId, "inventory_balances", "id,green_bean_lot_id,location_id,on_hand_grams,released_qty,reserved_qty,pending_qty,rejected_qty,quarantined_qty"),
    readRecipes(client, studioId),
    rows<Ingredient>(client, studioId, "recipe_ingredients", "id,recipe_version_id,line_no,display_name,ingredient_kind,target_ratio_bps"),
    rows<{id:string;recipe_version_id:string;sku_id:string;net_weight_grams:number;allowed_loss_bps:number}>(client, studioId, "packaging_boms", "id,recipe_version_id,sku_id,net_weight_grams,allowed_loss_bps"),
    rows<Sku>(client, studioId, "skus", "id,name,code,net_weight_grams"),
    rows<Named>(client, studioId, "cupping_templates", "id,name"),
    rows<{id:string;template_id:string;version_label:string;attributes_json:string;is_active:boolean}>(client, studioId, "cupping_template_versions", "id,template_id,version_label,attributes_json,is_active"),
    rows<Named>(client, studioId, "roaster_machines", "id,name"),
    rows<Named>(client, studioId, "green_bean_profiles", "id,name"),
    rows<Named>(client, studioId, "suppliers", "id,name"),
    rows<Named & {is_demo:boolean}>(client, studioId, "products", "id,name,is_demo"),
  ]);
  const skuNames = index(skus), templateNames = index(templates), byVersion = group(ingredients, i => i.recipe_version_id);
  const versions = recipes.flatMap(r => r.versions.map(v => ({...v, name:r.name, mode:r.mode, demo:r.demo,
    lines:(byVersion.get(v.id) ?? []).sort((a,b)=>a.line_no-b.line_no).map(i=>({id:i.id,name:i.display_name,ratioBps:i.target_ratio_bps}))})));
  return {
    stock, tasks, options, machines, recipes, versions, profiles, suppliers:localSuppliers, products:products.filter(p=>!p.is_demo).map(({id,name})=>({id,name})),
    balances: balances.map(b=>({lotId:b.green_bean_lot_id, locationId:b.location_id, ...greenBalance(b)})),
    boms: boms.filter(b=>versions.some(v=>v.id===b.recipe_version_id && v.status==="published" && !v.demo)).map(b=>({id:b.id,name:skuNames.get(b.sku_id)?.name ?? b.sku_id,netWeight:b.net_weight_grams,lossBps:b.allowed_loss_bps})),
    templates: templateVersions.filter(v=>v.is_active).map(v=>({id:v.id,name:(templateNames.get(v.template_id)?.name ?? "杯测模板")+" "+v.version_label,
      attributes:JSON.parse(v.attributes_json) as Array<{key:string;labelZh:string;min:number;max:number;step:number}>})),
  };
}
