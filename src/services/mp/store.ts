import { randomBytes, createHash } from "node:crypto";
import type { OrderStatus } from "@/domain/order";
import type { AddressInput } from "@/domain/mp/address";
import type { PricedLine } from "@/domain/mp/pricing";
import type { PublicStage } from "@/domain/mp/stages";
import type { PaymentStatus } from "@/domain/mp/types";

export type ConsumerAccount = {
  id: string;
  kind: "consumer";
  b2bStatus: "none";
  nickname: string | null;
  previewSubject?: string;
  wxOpenid?: string;
  /** 微信 session_key。禁止出现在任何响应里。 */
  sessionKey?: string;
  createdAt: string;
};

export type SessionRecord = {
  tokenHash: string;
  refreshHash: string;
  accountId: string;
  expiresAt: number;
  refreshExpiresAt: number;
  revoked: boolean;
};

export type AddressRecord = AddressInput & {
  id: string;
  accountId: string;
};

export type OrderRecord = {
  id: string;
  code: string;
  accountId: string;
  status: OrderStatus;
  channel: "miniprogram";
  paymentStatus: PaymentStatus;
  publicStage: PublicStage;
  lines: PricedLine[];
  address: AddressInput;
  buyerNote: string;
  subtotalMinor: number;
  shippingFeeMinor: number;
  totalMinor: number;
  createdAt: string;
  cancelledAt?: string;
};

export type IdempotencyRecord = {
  hash: string;
  orderId?: string;
  addressId?: string;
};

export type MpStoreOptions = {
  now?: () => number;
  rateLimit?: boolean;
};

const ACCESS_TTL_MS = 2 * 60 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export class MpPreviewStore {
  readonly accounts = new Map<string, ConsumerAccount>();
  readonly sessions = new Map<string, SessionRecord>();
  readonly refreshIndex = new Map<string, string>();
  readonly addresses = new Map<string, AddressRecord>();
  readonly orders = new Map<string, OrderRecord>();
  readonly idempotency = new Map<string, IdempotencyRecord>();
  /** 官方品种是否对顾客开放下单。缺省为开放。价格不可改。 */
  readonly offered = new Map<string, boolean>();
  onChange?: () => void;
  private readonly hits = new Map<string, number[]>();
  private readonly now: () => number;
  readonly rateLimit: boolean;

  constructor(options: MpStoreOptions = {}) {
    this.now = options.now ?? Date.now;
    this.rateLimit = options.rateLimit ?? true;
  }

  clock(): number {
    return this.now();
  }

  touch(): void {
    this.onChange?.();
  }

  isOffered(productId: string): boolean {
    return this.offered.get(productId) !== false;
  }

  allow(bucket: string, limit: number, windowMs: number): boolean {
    if (!this.rateLimit) return true;
    const now = this.now();
    const prev = (this.hits.get(bucket) ?? []).filter((ts) => now - ts < windowMs);
    if (prev.length >= limit) {
      this.hits.set(bucket, prev);
      return false;
    }
    prev.push(now);
    this.hits.set(bucket, prev);
    return true;
  }

  issueSession(accountId: string): { session: string; refreshToken: string; expiresAt: string } {
    const session = `mps_${randomBytes(24).toString("base64url")}`;
    const refreshToken = `mpr_${randomBytes(24).toString("base64url")}`;
    const tokenHash = sha(session);
    const refreshHash = sha(refreshToken);
    const expiresAt = this.now() + ACCESS_TTL_MS;
    this.sessions.set(tokenHash, {
      tokenHash,
      refreshHash,
      accountId,
      expiresAt,
      refreshExpiresAt: this.now() + REFRESH_TTL_MS,
      revoked: false,
    });
    this.refreshIndex.set(refreshHash, tokenHash);
    this.touch();
    return { session, refreshToken, expiresAt: new Date(expiresAt).toISOString() };
  }

  readSession(token: string): SessionRecord | undefined {
    return this.sessions.get(sha(token));
  }

  revokeToken(token: string): void {
    const record = this.readSession(token);
    if (!record) return;
    record.revoked = true;
    this.refreshIndex.delete(record.refreshHash);
  }

  rotate(refreshToken: string): SessionRecord | undefined {
    const refreshHash = sha(refreshToken);
    const tokenHash = this.refreshIndex.get(refreshHash);
    if (!tokenHash) return undefined;
    const current = this.sessions.get(tokenHash);
    if (!current || current.revoked || current.refreshExpiresAt <= this.now()) return undefined;
    current.revoked = true;
    this.refreshIndex.delete(refreshHash);
    return current;
  }
}

export function sha(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(9).toString("base64url")}`;
}
