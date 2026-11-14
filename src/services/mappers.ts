import type {
  GreenBeanLot,
  GreenBeanProfile,
  InventoryBalance,
  InventoryDocument,
  InventoryDocumentLine,
  InventoryMovement,
  Location,
  Supplier,
} from "@/domain/catalog";

type Row = Record<string, unknown>;

export function mapSupplier(row: Row): Supplier {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    name: String(row.name),
    contactNote: (row.contact_note as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapLocation(row: Row): Location {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    code: String(row.code),
    name: String(row.name),
    isDefault: Boolean(row.is_default),
    createdAt: String(row.created_at),
  };
}

export function mapProfile(row: Row): GreenBeanProfile {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    originCountry: String(row.origin_country),
    region: (row.region as string | null) ?? null,
    name: String(row.name),
    processMethod: (row.process_method as string | null) ?? null,
    variety: (row.variety as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapLot(row: Row): GreenBeanLot {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    profileId: String(row.profile_id),
    supplierId: String(row.supplier_id),
    supplierLotCode: String(row.supplier_lot_code),
    receivedDate: (row.received_date as string | null) ?? null,
    moisturePercent:
      row.moisture_percent === null || row.moisture_percent === undefined
        ? null
        : Number(row.moisture_percent),
    moistureMethod: (row.moisture_method as string | null) ?? null,
    densityValue:
      row.density_value === null || row.density_value === undefined
        ? null
        : Number(row.density_value),
    densityUnit: (row.density_unit as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapBalance(row: Row): InventoryBalance {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    greenBeanLotId: String(row.green_bean_lot_id),
    locationId: String(row.location_id),
    onHandGrams: Number(row.on_hand_grams),
    releasedQty: Number(row.released_qty),
    pendingQty: Number(row.pending_qty),
    quarantinedQty: Number(row.quarantined_qty),
    rejectedQty: Number(row.rejected_qty),
    reservedQty: Number(row.reserved_qty),
    updatedAt: String(row.updated_at),
  };
}

export function mapDocument(row: Row): InventoryDocument {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    documentType: row.document_type as InventoryDocument["documentType"],
    status: row.status as InventoryDocument["status"],
    idempotencyKey: String(row.idempotency_key),
    referenceDocumentId: (row.reference_document_id as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    postedAt: (row.posted_at as string | null) ?? null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapDocumentLine(row: Row): InventoryDocumentLine {
  return {
    id: String(row.id),
    documentId: String(row.document_id),
    lineNo: Number(row.line_no),
    greenBeanLotId: String(row.green_bean_lot_id),
    locationId: String(row.location_id),
    quantityGrams: Number(row.quantity_grams),
    qualityStatus: row.quality_status as InventoryDocumentLine["qualityStatus"],
    unitCostPerGramMinor:
      row.unit_cost_per_gram_minor === null ||
      row.unit_cost_per_gram_minor === undefined
        ? null
        : Number(row.unit_cost_per_gram_minor),
    currencyCode: String(row.currency_code ?? "CNY"),
  };
}

export function mapMovement(row: Row): InventoryMovement {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    documentId: String(row.document_id),
    documentLineId: (row.document_line_id as string | null) ?? null,
    greenBeanLotId: String(row.green_bean_lot_id),
    locationId: String(row.location_id),
    movementType: String(row.movement_type),
    quantityGrams: Number(row.quantity_grams),
    qualityStatus: row.quality_status as InventoryMovement["qualityStatus"],
    direction: row.direction as "in" | "out",
    balanceAfterOnHand: Number(row.balance_after_on_hand),
    createdAt: String(row.created_at),
  };
}
