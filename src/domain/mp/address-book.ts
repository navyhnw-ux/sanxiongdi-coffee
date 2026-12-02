import type { AddressInput } from "./address";
import { mpErr, mpOk, type MpResult } from "./types";

export type StoredAddress = AddressInput & {
  id: string;
  createdAt: string;
};

function oldestId(rows: readonly StoredAddress[]): string | null {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
  return sorted[0]?.id ?? null;
}

/** 有地址时恰好一个默认。优先使用 preferredId，否则用最早创建的地址。 */
export function withSingleDefault(
  rows: readonly StoredAddress[],
  preferredId: string | null,
): StoredAddress[] {
  if (rows.length === 0) return [];
  const chosen = preferredId && rows.some((row) => row.id === preferredId) ? preferredId : oldestId(rows);
  return rows.map((row) => ({ ...row, isDefault: row.id === chosen }));
}

export function applyAddressCreate(
  existing: readonly StoredAddress[],
  created: StoredAddress,
): MpResult<StoredAddress[]> {
  if (existing.some((row) => row.id === created.id)) {
    return mpErr("CONFLICT", "地址编号重复");
  }
  const preferred =
    created.isDefault || !existing.some((row) => row.isDefault)
      ? created.id
      : (existing.find((row) => row.isDefault)?.id ?? created.id);
  return mpOk(withSingleDefault([...existing, created], preferred));
}

export function applyAddressUpdate(
  existing: readonly StoredAddress[],
  addressId: string,
  input: AddressInput,
): MpResult<StoredAddress[]> {
  const current = existing.find((row) => row.id === addressId);
  if (!current) return mpErr("NOT_FOUND", "找不到地址");
  const updated = existing.map((row) =>
    row.id === addressId ? { ...row, ...input, id: row.id, createdAt: row.createdAt } : row,
  );
  const otherDefault = existing.find((row) => row.isDefault && row.id !== addressId);
  const preferred = input.isDefault ? addressId : (otherDefault?.id ?? addressId);
  return mpOk(withSingleDefault(updated, preferred));
}

export function applyAddressDelete(
  existing: readonly StoredAddress[],
  addressId: string,
): MpResult<StoredAddress[]> {
  if (!existing.some((row) => row.id === addressId)) {
    return mpErr("NOT_FOUND", "找不到地址");
  }
  const rest = existing.filter((row) => row.id !== addressId);
  const kept = rest.find((row) => row.isDefault)?.id ?? null;
  return mpOk(withSingleDefault(rest, kept));
}
