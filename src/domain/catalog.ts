import type { QualityStatus } from "./types";

export type Supplier = {
  id: string;
  ownerId: string;
  name: string;
  contactNote: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Location = {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  isDefault: boolean;
  createdAt: string;
};

export type GreenBeanProfile = {
  id: string;
  ownerId: string;
  originCountry: string;
  region: string | null;
  name: string;
  processMethod: string | null;
  variety: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GreenBeanLot = {
  id: string;
  ownerId: string;
  profileId: string;
  supplierId: string;
  supplierLotCode: string;
  receivedDate: string | null;
  moisturePercent: number | null;
  moistureMethod: string | null;
  densityValue: number | null;
  densityUnit: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DocumentType =
  | "goods_receipt"
  | "reversal"
  | "quality_release"
  | "reservation"
  | "reservation_release";

export type DocumentStatus = "draft" | "posted" | "reversed";

export type InventoryDocument = {
  id: string;
  ownerId: string;
  documentType: DocumentType;
  status: DocumentStatus;
  idempotencyKey: string;
  referenceDocumentId: string | null;
  notes: string | null;
  postedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InventoryDocumentLine = {
  id: string;
  documentId: string;
  lineNo: number;
  greenBeanLotId: string;
  locationId: string;
  quantityGrams: number;
  qualityStatus: QualityStatus;
  unitCostPerGramMinor: number | null;
  currencyCode: string;
};

export type InventoryBalance = {
  id: string;
  ownerId: string;
  greenBeanLotId: string;
  locationId: string;
  onHandGrams: number;
  releasedQty: number;
  pendingQty: number;
  quarantinedQty: number;
  rejectedQty: number;
  reservedQty: number;
  updatedAt: string;
};

export type InventoryMovement = {
  id: string;
  ownerId: string;
  documentId: string;
  documentLineId: string | null;
  greenBeanLotId: string;
  locationId: string;
  movementType: string;
  quantityGrams: number;
  qualityStatus: QualityStatus;
  direction: "in" | "out";
  balanceAfterOnHand: number;
  createdAt: string;
};

export type GreenLotListItem = GreenBeanLot & {
  profileName: string;
  originCountry: string;
  region: string | null;
  processMethod: string | null;
  variety: string | null;
  supplierName: string;
  balances: InventoryBalance[];
};
