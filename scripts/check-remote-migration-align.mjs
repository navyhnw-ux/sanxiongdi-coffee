#!/usr/bin/env node
/**
 * R8.2：只读对比「远程 schema_migrations 快照 JSON」与仓库权威 migration。
 * 不连接数据库、不写远程。用法：
 *   node scripts/check-remote-migration-align.mjs path/to/remote.json
 *
 * JSON 格式：[{ "version"?: string, "name": string }, ...]
 * name 可为完整文件名或历史 part 别名。
 */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const migrationsDir = resolve(root, "supabase/migrations");

const REMOTE_ALIAS_TO_CANONICAL = {
  rls_initplan_and_fk_indexes_part1: "20261115_rls_initplan_and_fk_indexes.sql",
  rls_initplan_and_fk_indexes_part2: "20261115_rls_initplan_and_fk_indexes.sql",
  rls_initplan_and_fk_indexes_part3: "20261115_rls_initplan_and_fk_indexes.sql",
  rls_initplan_and_fk_indexes: "20261115_rls_initplan_and_fk_indexes.sql",
  studios_members_part1: "20261115_studios_members.sql",
  studios_members_part2: "20261115_studios_members.sql",
  studios_members_part3: "20261115_studios_members.sql",
  studios_members_part4: "20261115_studios_members.sql",
  studios_members: "20261115_studios_members.sql",
  r82_accept_studio_invite: "20261116_r82_accept_studio_invite.sql",
  r82_inventory_rpc: "20261116_r82_inventory_rpc.sql",
};

function stem(file) {
  return file.replace(/\.sql$/, "");
}

function normalizeRemoteName(name) {
  const n = String(name || "").trim();
  if (!n) return null;
  if (n.endsWith(".sql")) return n;
  if (REMOTE_ALIAS_TO_CANONICAL[n]) return REMOTE_ALIAS_TO_CANONICAL[n];
  // version_name → try match file ending
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql"));
  const hit = files.find((f) => f === n || stem(f) === n || stem(f).endsWith(`_${n}`));
  return hit ?? n;
}

function main() {
  const snapPath = process.argv[2];
  if (!snapPath) {
    console.error(
      "usage: node scripts/check-remote-migration-align.mjs <remote-schema-migrations.json>",
    );
    process.exitCode = 2;
    return;
  }
  const abs = resolve(process.cwd(), snapPath);
  if (!existsSync(abs)) {
    console.error(`migration-align: 找不到快照文件 ${abs}`);
    process.exitCode = 1;
    return;
  }

  const remoteRaw = JSON.parse(readFileSync(abs, "utf8"));
  if (!Array.isArray(remoteRaw)) {
    console.error("migration-align: JSON 须为数组");
    process.exitCode = 1;
    return;
  }

  const canonical = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const remoteCanonical = new Set();
  const unknownRemote = [];
  const seenNames = new Set();
  for (const row of remoteRaw) {
    const name = row.name ?? row.version ?? "";
    seenNames.add(String(name).trim().replace(/\.sql$/, ""));
    const mapped = normalizeRemoteName(name);
    if (!mapped) continue;
    if (canonical.includes(mapped)) remoteCanonical.add(mapped);
    else if (Object.values(REMOTE_ALIAS_TO_CANONICAL).includes(mapped)) {
      remoteCanonical.add(mapped);
    } else {
      unknownRemote.push(String(name));
    }
  }

  // A single historical part must never count as the complete migration.
  for (const [prefix, count] of [["rls_initplan_and_fk_indexes", 3], ["studios_members", 4]]) {
    const parts = Array.from({ length: count }, (_, i) => `${prefix}_part${i + 1}`);
    const present = parts.filter((part) => seenNames.has(part));
    if (present.length && present.length !== count) {
      console.error(`migration-align: incomplete split migration ${prefix}: ${present.length}/${count}`);
      process.exitCode = 1;
    }
  }

  const missingOnRemote = canonical.filter((f) => !remoteCanonical.has(f));
  const planned = (file) => file.includes("r82_") || [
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
  ].includes(file);
  const pendingApply = missingOnRemote.filter(planned);
  const unexplainedMissing = missingOnRemote.filter((file) => !planned(file));

  console.log("migration-align: 只读对比结果");
  console.log(`  仓库文件: ${canonical.length}`);
  console.log(`  远程已覆盖权威文件: ${remoteCanonical.size}`);
  if (pendingApply.length) {
    console.log(`  待用户确认后 apply: ${pendingApply.join(", ")}`);
  }
  if (unexplainedMissing.length) {
    console.error(
      `  远程缺少且不在待发布清单中: ${unexplainedMissing.join(", ")}`,
    );
    process.exitCode = 1;
  }
  if (unknownRemote.length) {
    console.error(`  远程未知条目: ${unknownRemote.join(", ")}`);
    process.exitCode = 1;
  }

  if (!process.exitCode) {
    console.log("migration-align: OK（可解释一致或仅缺待发布迁移）");
  }
}

main();
