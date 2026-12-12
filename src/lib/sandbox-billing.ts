import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { statSync } from "node:fs";
import { z } from "zod";

const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const eventFields = {
  sandbox: z.literal(true),
  eventId: identifier,
  invoiceId: identifier,
  amountFen: z.number().int().min(1).max(10_000_000),
  currency: z.literal("CNY"),
};

const sandboxBillingEvent = z.discriminatedUnion("type", [
  z.strictObject({ ...eventFields, type: z.literal("invoice.recorded") }),
  z.strictObject({ ...eventFields, type: z.literal("refund.recorded"), refundId: identifier }),
]);

export function verifySandboxEvent(raw: Uint8Array, signature: string, timestamp: string, secret: string, now: number) {
  if (secret.length < 32 || !/^\d{10}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(signature)) return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return false;
  const expected = createHmac("sha256", secret).update(timestamp + ".").update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

export function parseSandboxEvent(raw: Uint8Array) {
  try {
    return sandboxBillingEvent.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)));
  } catch {
    return null;
  }
}

type SandboxEvent = z.infer<typeof sandboxBillingEvent>;
type BillingOutcome = "recorded" | "duplicate" | "conflict" | "invoice_missing";

export function recordSandboxBillingEvent(path: string, event: SandboxEvent, raw: Uint8Array): BillingOutcome {
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true });
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS sandbox_invoices (
        id TEXT PRIMARY KEY,
        amount_fen INTEGER NOT NULL CHECK (amount_fen > 0)
      );
      CREATE TABLE IF NOT EXISTS sandbox_refunds (
        id TEXT PRIMARY KEY,
        invoice_id TEXT NOT NULL REFERENCES sandbox_invoices(id),
        amount_fen INTEGER NOT NULL CHECK (amount_fen > 0)
      );
      CREATE TABLE IF NOT EXISTS sandbox_billing_events (id TEXT PRIMARY KEY, digest TEXT NOT NULL);
    `);
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = applyEvent(db, event, createHash("sha256").update(raw).digest("hex"));
      db.exec(result === "recorded" ? "COMMIT" : "ROLLBACK");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    db.close();
  }
}

function applyEvent(db: DatabaseSync, event: SandboxEvent, digest: string): BillingOutcome {
  const receipt = db.prepare("SELECT digest FROM sandbox_billing_events WHERE id = ?").get(event.eventId);
  if (receipt) return receipt.digest === digest ? "duplicate" : "conflict";
  const invoice = db.prepare("SELECT amount_fen FROM sandbox_invoices WHERE id = ?").get(event.invoiceId);
  if (event.type === "invoice.recorded") {
    if (invoice) return "conflict";
    db.prepare("INSERT INTO sandbox_invoices VALUES (?, ?)").run(event.invoiceId, event.amountFen);
  } else {
    if (!invoice) return "invoice_missing";
    const duplicateRefund = db.prepare("SELECT 1 FROM sandbox_refunds WHERE id = ?").get(event.refundId);
    const totals = db.prepare("SELECT COALESCE(SUM(amount_fen), 0) AS refunded FROM sandbox_refunds WHERE invoice_id = ?")
      .get(event.invoiceId);
    if (duplicateRefund || Number(totals?.refunded) + event.amountFen > Number(invoice.amount_fen)) return "conflict";
    db.prepare("INSERT INTO sandbox_refunds VALUES (?, ?, ?)").run(event.refundId, event.invoiceId, event.amountFen);
  }
  db.prepare("INSERT INTO sandbox_billing_events VALUES (?, ?)").run(event.eventId, digest);
  return "recorded";
}

export function listSandboxInvoices(path: string, offset: number) {
  if (!statSync(path, { throwIfNoEntry: false })) return { invoices: [], hasMore: false };
  const db = new DatabaseSync(path, { readOnly: true, enableForeignKeyConstraints: true });
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    const initialized = db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'sandbox_invoices'").get();
    if (!initialized) return { invoices: [], hasMore: false };
    const rows = db.prepare(`
      SELECT i.id, i.amount_fen, coalesce(sum(r.amount_fen), 0) AS refunded_fen
      FROM sandbox_invoices i
      LEFT JOIN sandbox_refunds r ON i.id = r.invoice_id
      GROUP BY i.id
      ORDER BY i.id
      LIMIT 51 OFFSET ?
    `).all(offset);
    return {
      invoices: rows.slice(0, 50).map((row) => ({
        id: String(row.id),
        amountFen: Number(row.amount_fen),
        refundedFen: Number(row.refunded_fen),
      })),
      hasMore: rows.length > 50,
    };
  } finally {
    db.close();
  }
}
