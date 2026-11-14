import type { DatabaseSync } from "node:sqlite";
import type {
  GreenBeanLot,
  GreenBeanProfile,
  GreenLotListItem,
  Location,
  Supplier,
} from "@/domain/catalog";
import { err, ok, type Result } from "@/domain/result";
import { withTransaction } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import { mapBalance, mapLocation, mapLot, mapProfile, mapSupplier } from "./mappers";

function nowIso() {
  return new Date().toISOString();
}

export function createSupplier(
  db: DatabaseSync,
  input: { name: string; contactNote?: string | null },
  ownerId = LOCAL_OWNER_ID,
): Result<Supplier> {
  const name = input.name.trim();
  if (!name) return err("INVALID_INPUT", "供应商名称不能为空");

  try {
    const id = crypto.randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO suppliers (id, owner_id, name, contact_note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, ownerId, name, input.contactNote?.trim() || null, now, now);
    const row = db.prepare(`SELECT * FROM suppliers WHERE id = ?`).get(id)!;
    return ok(mapSupplier(row as Record<string, unknown>));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.includes("UNIQUE")) {
      return err("CONFLICT", "同名供应商已存在");
    }
    throw e;
  }
}

export function listSuppliers(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): Supplier[] {
  const rows = db
    .prepare(
      `SELECT * FROM suppliers WHERE owner_id = ? ORDER BY name COLLATE NOCASE`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map(mapSupplier);
}

export function createGreenBeanProfile(
  db: DatabaseSync,
  input: {
    name: string;
    originCountry: string;
    region?: string | null;
    processMethod?: string | null;
    variety?: string | null;
    notes?: string | null;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<GreenBeanProfile> {
  const name = input.name.trim();
  const originCountry = input.originCountry.trim();
  if (!name || !originCountry) {
    return err("INVALID_INPUT", "档案名称与产地国家为必填");
  }

  try {
    const id = crypto.randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO green_bean_profiles
       (id, owner_id, origin_country, region, name, process_method, variety, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      ownerId,
      originCountry,
      input.region?.trim() || null,
      name,
      input.processMethod?.trim() || null,
      input.variety?.trim() || null,
      input.notes?.trim() || null,
      now,
      now,
    );
    const row = db
      .prepare(`SELECT * FROM green_bean_profiles WHERE id = ?`)
      .get(id)!;
    return ok(mapProfile(row as Record<string, unknown>));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.includes("UNIQUE")) {
      return err("CONFLICT", "同名生豆档案已存在");
    }
    throw e;
  }
}

export function listGreenBeanProfiles(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): GreenBeanProfile[] {
  const rows = db
    .prepare(
      `SELECT * FROM green_bean_profiles WHERE owner_id = ? ORDER BY name COLLATE NOCASE`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map(mapProfile);
}

export function createGreenBeanLot(
  db: DatabaseSync,
  input: {
    profileId: string;
    supplierId: string;
    supplierLotCode: string;
    receivedDate?: string | null;
    moisturePercent?: number | null;
    moistureMethod?: string | null;
    notes?: string | null;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<GreenBeanLot> {
  const code = input.supplierLotCode.trim();
  if (!code) return err("INVALID_INPUT", "供应商批次号不能为空");
  if (
    input.moisturePercent !== null &&
    input.moisturePercent !== undefined &&
    (!Number.isFinite(input.moisturePercent) ||
      input.moisturePercent < 0 ||
      input.moisturePercent > 100)
  ) {
    return err("INVALID_INPUT", "水分百分比无效");
  }

  const profile = db
    .prepare(`SELECT id FROM green_bean_profiles WHERE id = ? AND owner_id = ?`)
    .get(input.profileId, ownerId);
  if (!profile) return err("NOT_FOUND", "生豆档案不存在");

  const supplier = db
    .prepare(`SELECT id FROM suppliers WHERE id = ? AND owner_id = ?`)
    .get(input.supplierId, ownerId);
  if (!supplier) return err("NOT_FOUND", "供应商不存在");

  try {
    const id = crypto.randomUUID();
    const now = nowIso();
    db.prepare(
      `INSERT INTO green_bean_lots
       (id, owner_id, profile_id, supplier_id, supplier_lot_code, received_date,
        moisture_percent, moisture_method, density_value, density_unit, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`,
    ).run(
      id,
      ownerId,
      input.profileId,
      input.supplierId,
      code,
      input.receivedDate || null,
      input.moisturePercent ?? null,
      input.moistureMethod?.trim() || null,
      input.notes?.trim() || null,
      now,
      now,
    );
    const row = db.prepare(`SELECT * FROM green_bean_lots WHERE id = ?`).get(id)!;
    return ok(mapLot(row as Record<string, unknown>));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.includes("UNIQUE")) {
      return err(
        "CONFLICT",
        "同一供应商下供应商批次号已存在，不能混成一个 Lot",
      );
    }
    throw e;
  }
}

export function listLocations(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): Location[] {
  const rows = db
    .prepare(
      `SELECT * FROM locations WHERE owner_id = ? ORDER BY is_default DESC, name`,
    )
    .all(ownerId) as Record<string, unknown>[];
  return rows.map(mapLocation);
}

export function getDefaultLocation(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): Location | null {
  const row = db
    .prepare(
      `SELECT * FROM locations WHERE owner_id = ? AND is_default = 1 LIMIT 1`,
    )
    .get(ownerId) as Record<string, unknown> | undefined;
  return row ? mapLocation(row) : null;
}

export function listGreenLotsWithBalances(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): GreenLotListItem[] {
  const lots = db
    .prepare(
      `SELECT l.*,
              p.name AS profile_name,
              p.origin_country,
              p.region,
              p.process_method,
              p.variety,
              s.name AS supplier_name
       FROM green_bean_lots l
       JOIN green_bean_profiles p ON p.id = l.profile_id
       JOIN suppliers s ON s.id = l.supplier_id
       WHERE l.owner_id = ?
       ORDER BY l.created_at DESC`,
    )
    .all(ownerId) as Record<string, unknown>[];

  const balances = db
    .prepare(`SELECT * FROM inventory_balances WHERE owner_id = ?`)
    .all(ownerId) as Record<string, unknown>[];
  const byLot = new Map<string, ReturnType<typeof mapBalance>[]>();
  for (const row of balances) {
    const b = mapBalance(row);
    const list = byLot.get(b.greenBeanLotId) ?? [];
    list.push(b);
    byLot.set(b.greenBeanLotId, list);
  }

  return lots.map((row) => ({
    ...mapLot(row),
    profileName: String(row.profile_name),
    originCountry: String(row.origin_country),
    region: (row.region as string | null) ?? null,
    processMethod: (row.process_method as string | null) ?? null,
    variety: (row.variety as string | null) ?? null,
    supplierName: String(row.supplier_name),
    balances: byLot.get(String(row.id)) ?? [],
  }));
}

export function getGreenLotDetail(
  db: DatabaseSync,
  lotId: string,
  ownerId = LOCAL_OWNER_ID,
): Result<GreenLotListItem> {
  const row = db
    .prepare(
      `SELECT l.*,
              p.name AS profile_name,
              p.origin_country,
              p.region,
              p.process_method,
              p.variety,
              s.name AS supplier_name
       FROM green_bean_lots l
       JOIN green_bean_profiles p ON p.id = l.profile_id
       JOIN suppliers s ON s.id = l.supplier_id
       WHERE l.id = ? AND l.owner_id = ?`,
    )
    .get(lotId, ownerId) as Record<string, unknown> | undefined;
  if (!row) return err("NOT_FOUND", "生豆 Lot 不存在");

  const balances = (
    db
      .prepare(
        `SELECT * FROM inventory_balances WHERE owner_id = ? AND green_bean_lot_id = ?`,
      )
      .all(ownerId, lotId) as Record<string, unknown>[]
  ).map(mapBalance);

  return ok({
    ...mapLot(row),
    profileName: String(row.profile_name),
    originCountry: String(row.origin_country),
    region: (row.region as string | null) ?? null,
    processMethod: (row.process_method as string | null) ?? null,
    variety: (row.variety as string | null) ?? null,
    supplierName: String(row.supplier_name),
    balances,
  });
}

/** 便捷：在同一事务中创建供应商（可选复用）+ 档案 + Lot */
export function createLotBundle(
  db: DatabaseSync,
  input: {
    supplierName: string;
    profileName: string;
    originCountry: string;
    region?: string | null;
    processMethod?: string | null;
    variety?: string | null;
    supplierLotCode: string;
    moisturePercent?: number | null;
    moistureMethod?: string | null;
  },
  ownerId = LOCAL_OWNER_ID,
): Result<{ supplier: Supplier; profile: GreenBeanProfile; lot: GreenBeanLot }> {
  return withTransaction(db, () => {
    let supplier = listSuppliers(db, ownerId).find(
      (s) => s.name === input.supplierName.trim(),
    );
    if (!supplier) {
      const created = createSupplier(
        db,
        { name: input.supplierName },
        ownerId,
      );
      if (!created.ok) return created;
      supplier = created.value;
    }

    let profile = listGreenBeanProfiles(db, ownerId).find(
      (p) => p.name === input.profileName.trim(),
    );
    if (!profile) {
      const created = createGreenBeanProfile(
        db,
        {
          name: input.profileName,
          originCountry: input.originCountry,
          region: input.region,
          processMethod: input.processMethod,
          variety: input.variety,
        },
        ownerId,
      );
      if (!created.ok) return created;
      profile = created.value;
    }

    const lot = createGreenBeanLot(
      db,
      {
        profileId: profile.id,
        supplierId: supplier.id,
        supplierLotCode: input.supplierLotCode,
        moisturePercent: input.moisturePercent,
        moistureMethod: input.moistureMethod,
      },
      ownerId,
    );
    if (!lot.ok) return lot;

    return ok({ supplier, profile, lot: lot.value });
  });
}
