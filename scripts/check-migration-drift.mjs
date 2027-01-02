#!/usr/bin/env node
/**
 * R8.2 P1-6：migration 漂移检查（本地 / CI，不连接远程库）。
 *
 * - 校验仓库 supabase/migrations 文件命名与必备清单
 * - 声明远程曾拆分的版本别名，防止误以为可直接 db push
 * - 退出码 0 = 仓库侧一致；非 0 = 漂移或清单缺失
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const migrationsDir = resolve(root, "supabase/migrations");

/** 仓库权威 migration 文件（按 apply 顺序） */
const CANONICAL_FILES = [
  "20261114_sprint1_inventory.sql",
  "20261115_sprint2_roast.sql",
  "20261115_sprint3_curves.sql",
  "20261115_sprint4_cupping.sql",
  "20261115_sprint5_recipes.sql",
  "20261115_sprint6_orders.sql",
  "20261115_sprint7_suggestions.sql",
  "20261115_supabase_auth_rls.sql",
  "20261115_rls_initplan_and_fk_indexes.sql",
  "20261115_studios_members.sql",
  "20261116_r82_accept_studio_invite.sql",
  "20261116_r82_inventory_rpc.sql",
  "20261204022344_mp_consumer_retail_schema.sql",
  "20261204070152_mp_gateway_consumer_sessions.sql",
  "20261204071115_mp_gateway_consumer_orders.sql",
  "20261204071629_mp_gateway_public_catalog.sql",
  "20261204072053_mp_gateway_merchant_fulfillment.sql",
  "20261204072402_mp_gateway_merchant_catalog.sql",
  "20261204090028_mp_gateway_published_trace.sql",
  "20261204090409_mp_gateway_trace_publication.sql",
  "20261204094554_mp_gateway_public_rate_limits.sql",
  "20261207152720_studio_order_create_idempotency.sql",
  "20261208130428_authentication_v2.sql",
  "20261210073650_workspace_membership.sql",
  "20261212134430_authentication_v3.sql",
  "20261213005900_roast_analysis_entity_key.sql",
  "20261213010200_release_finished_lot.sql",
  "20261213012704_atomic_counter_stock.sql",
  "20261218081000_mp_order_positive_price.sql",
  "20261218091000_commercial_member_limits.sql",
  "20261220163000_commercial_operations.sql",
  "20261221040000_stripe_billing.sql",
  "20261227161903_atomic_staff_receipt_roast_issue.sql",
  "20261228162417_atomic_staff_production_workflow.sql",
  "20261228162542_staff_production_disambiguate_variables.sql",
  "20261228163314_atomic_staff_master_data.sql",
  "20261228163457_staff_issue_known_cost_lineage.sql",
  "20261228163949_staff_retire_unsafe_legacy_production_rpc.sql",
  "20261229160000_first_receipt_balance_lock.sql",
  "20270101120000_staff_wechat_identity.sql",
];

/**
 * 远程曾拆分 / 别名 → 仓库单文件。
 * CI 用此表阻断「以为远程已与仓库一一对应」的误判。
 */
const REMOTE_SPLIT_ALIASES = {
  "20261115_rls_initplan_and_fk_indexes.sql": [
    "rls_initplan_and_fk_indexes_part1",
    "rls_initplan_and_fk_indexes_part2",
    "rls_initplan_and_fk_indexes_part3",
  ],
  "20261115_studios_members.sql": [
    "studios_members_part1",
    "studios_members_part2",
    "studios_members_part3",
    "studios_members_part4",
  ],
};

const NAME_RE = /^\d{8}(?:\d{6})?_[a-z0-9_]+\.sql$/;

function fail(msg) {
  console.error(`migration-drift: FAIL — ${msg}`);
  process.exitCode = 1;
}

function main() {
  if (!existsSync(migrationsDir)) {
    fail(`缺少目录 ${migrationsDir}`);
    return;
  }

  const onDisk = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of onDisk) {
    if (!NAME_RE.test(file)) {
      fail(`非法文件名: ${file}（期望 YYYYMMDD_name.sql 或 YYYYMMDDHHMMSS_name.sql）`);
    }
  }

  for (const file of CANONICAL_FILES) {
    if (!onDisk.includes(file)) {
      fail(`权威清单缺失文件: ${file}`);
    }
  }

  const unexpected = onDisk.filter((f) => !CANONICAL_FILES.includes(f));
  if (unexpected.length) {
    fail(
      `磁盘上有未登记进权威清单的 migration（请更新 scripts/check-migration-drift.mjs）: ${unexpected.join(", ")}`,
    );
  }

  for (const [canonical, aliases] of Object.entries(REMOTE_SPLIT_ALIASES)) {
    if (!CANONICAL_FILES.includes(canonical)) {
      fail(`REMOTE_SPLIT_ALIASES 引用了非权威文件: ${canonical}`);
    }
    if (!aliases.length) {
      fail(`${canonical} 的远程别名列表为空`);
    }
  }

  // 文档需提及勿盲目 db push
  const syncDoc = resolve(root, "docs/supabase-sync.md");
  if (existsSync(syncDoc)) {
    const text = readFileSync(syncDoc, "utf8");
    if (!/db push/i.test(text) || !/schema_migrations/i.test(text)) {
      fail("docs/supabase-sync.md 须说明 schema_migrations 与勿盲目 db push");
    }
  } else {
    fail("缺少 docs/supabase-sync.md");
  }

  if (process.exitCode) return;

  console.log("migration-drift: OK");
  console.log(`  canonical files: ${CANONICAL_FILES.length}`);
  console.log(
    `  remote split maps: ${Object.keys(REMOTE_SPLIT_ALIASES).length} files`,
  );
  console.log(
    "  note: 本检查不连接远程；apply 前请人工核对 supabase_migrations.schema_migrations",
  );
}

main();
