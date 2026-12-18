import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";
import { listSandboxInvoices } from "@/lib/sandbox-billing";

const secret = "fixture-key-for-isolated-billing-only";
const invoice = {
  sandbox: true, type: "invoice.recorded", eventId: "event-invoice", invoiceId: "invoice",
  amountFen: 1000, currency: "CNY",
};
let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "coffee-billing-test-"));
  vi.stubEnv("BILLING_SANDBOX_ENABLED", "1");
  vi.stubEnv("BILLING_SANDBOX_LEDGER_PATH", join(directory, "ledger.sqlite"));
  vi.stubEnv("BILLING_SANDBOX_WEBHOOK_SECRET", secret);
  vi.stubEnv("VERCEL_ENV", "preview");
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true });
});

function send(fields: unknown, key = secret, time = Math.floor(Date.now() / 1000)) {
  const body = JSON.stringify(fields);
  return POST(new Request("http://localhost/api/billing/sandbox/webhook", {
    method: "POST",
    headers: {
      "x-sandbox-timestamp": String(time),
      "x-sandbox-signature": createHmac("sha256", key).update(`${time}.${body}`).digest("hex"),
    },
    body,
  }));
}

it("rejects missing trust, stale and non-sandbox events, and production", async () => {
  expect((await send(invoice, "incorrect-sandbox-signing-secret")).status).toBe(401);
  expect((await send(invoice, secret, Math.floor(Date.now() / 1000) - 301)).status).toBe(401);
  expect((await send({ ...invoice, sandbox: false })).status).toBe(400);
  vi.stubEnv("VERCEL_ENV", "production");
  expect((await send(invoice)).status).toBe(404);
});

it("records signed invoice and refund receipts once and rejects changed replays or excess refunds", async () => {
  const ledger = join(directory, "ledger.sqlite");
  expect(listSandboxInvoices(ledger, 0)).toEqual({ invoices: [], hasMore: false });
  const refund = { ...invoice, type: "refund.recorded", eventId: "event-refund", refundId: "refund", amountFen: 700 };
  expect((await send(refund)).status).toBe(409);
  expect(await (await send(invoice)).json()).toEqual({ sandbox: true, receipt: "recorded" });
  expect(await (await send(invoice)).json()).toEqual({ sandbox: true, receipt: "duplicate" });
  expect((await send({ ...invoice, amountFen: 999 })).status).toBe(409);
  expect(await (await send(refund)).json()).toEqual({ sandbox: true, receipt: "recorded" });
  expect(await (await send(refund)).json()).toEqual({ sandbox: true, receipt: "duplicate" });
  expect((await send({ ...refund, eventId: "event-refund-2", refundId: "refund-2", amountFen: 301 })).status).toBe(409);
  expect((await send({ ...refund, eventId: "event-refund-2", refundId: "refund-2", amountFen: 300 })).status).toBe(200);
  expect(listSandboxInvoices(ledger, 0)).toEqual({
    invoices: [{ id: "invoice", amountFen: 1000, refundedFen: 1000 }], hasMore: false,
  });
});
