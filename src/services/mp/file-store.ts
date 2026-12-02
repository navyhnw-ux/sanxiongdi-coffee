import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import type { PublicStage } from "@/domain/mp/stages";
import { MpPreviewStore, type AddressRecord, type ConsumerAccount, type IdempotencyRecord, type OrderRecord, type SessionRecord } from "./store";

export type PreviewSnapshot = {
  accounts: ConsumerAccount[];
  sessions: SessionRecord[];
  addresses: AddressRecord[];
  orders: OrderRecord[];
  idempotency: Array<{ key: string; record: IdempotencyRecord }>;
  offered: Array<{ productId: string; offered: boolean }>;
};

/**
 * 本地开发预览文件，路径 `.data/mp-sales-preview.json`。不连接托管库。
 * Vercel serverless 的磁盘是临时的，实例之间也不共享，这份文件不能当作线上订单存储。
 */
export function previewFilePath(cwd = process.cwd()): string {
  return path.join(cwd, ".data", "mp-sales-preview.json");
}

export function readPreviewSnapshot(file: string): PreviewSnapshot | null {
  if (!existsSync(file)) return null;
  const parsed = JSON.parse(readFileSync(file, "utf8")) as PreviewSnapshot;
  if (!parsed || !Array.isArray(parsed.orders)) return null;
  return parsed;
}

export function writePreviewSnapshot(file: string, snapshot: PreviewSnapshot): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(snapshot));
}

export function snapshotStore(store: MpPreviewStore): PreviewSnapshot {
  return {
    accounts: [...store.accounts.values()].map((account) => ({
      ...account,
      sessionKey: undefined,
    })),
    sessions: [...store.sessions.values()],
    addresses: [...store.addresses.values()],
    orders: [...store.orders.values()],
    idempotency: [...store.idempotency.entries()].map(([key, record]) => ({ key, record })),
    offered: [...store.offered.entries()].map(([productId, offered]) => ({ productId, offered })),
  };
}

export function hydrateStore(store: MpPreviewStore, snapshot: PreviewSnapshot): void {
  store.accounts.clear();
  store.sessions.clear();
  store.refreshIndex.clear();
  store.addresses.clear();
  store.orders.clear();
  store.idempotency.clear();
  store.offered.clear();
  for (const account of snapshot.accounts ?? []) store.accounts.set(account.id, account);
  for (const session of snapshot.sessions ?? []) {
    store.sessions.set(session.tokenHash, session);
    if (!session.revoked) store.refreshIndex.set(session.refreshHash, session.tokenHash);
  }
  for (const address of snapshot.addresses ?? []) store.addresses.set(address.id, address);
  for (const order of snapshot.orders ?? []) {
    const withStage = order.publicStage ? order : { ...order, publicStage: "已下单" as PublicStage };
    store.orders.set(order.id, withStage);
  }
  for (const entry of snapshot.idempotency ?? []) store.idempotency.set(entry.key, entry.record);
  for (const entry of snapshot.offered ?? []) store.offered.set(entry.productId, entry.offered);
}

export function attachFilePersistence(store: MpPreviewStore, file = previewFilePath()): void {
  const existing = readPreviewSnapshot(file);
  if (existing) hydrateStore(store, existing);
  store.onChange = () => writePreviewSnapshot(file, snapshotStore(store));
}
