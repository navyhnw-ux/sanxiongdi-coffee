/** Populate a fresh local-only SQLite database for the browser review fixture. */
import { existsSync } from "node:fs";
import { openDatabase } from "@/db/client";
import { ensureDemoCommerceCatalog } from "@/services/commerce-service";

const sqlitePath = process.env.SQLITE_PATH;
if (!sqlitePath || existsSync(sqlitePath)) {
  throw new Error("Set SQLITE_PATH to a fresh fixture database path.");
}
const db = openDatabase(sqlitePath);
try {
  const { customerId, skuId, finishedLotId } = ensureDemoCommerceCatalog(db);
  if (!finishedLotId) throw new Error("Fixture stock could not be seeded.");
  const product = db.prepare("SELECT product_id AS productId FROM skus WHERE id = ?").get(skuId) as {
    productId: string;
  };
  db.prepare("UPDATE customers SET name = ?, contact_note = NULL, is_demo = 0 WHERE id = ?")
    .run("合成验收顾客", customerId);
  db.prepare("UPDATE finished_lots SET lot_code = ?, on_hand_bags = 4, released_bags = 4, is_demo = 0 WHERE id = ?")
    .run("3B-DEMO-241", finishedLotId);
  console.log(JSON.stringify({ customerId, skuId, productId: product.productId, finishedLotId }));
} finally {
  db.close();
}
