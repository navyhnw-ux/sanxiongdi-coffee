import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

type NoteRecord = {
  value: string;
  updatedAt: string;
};

function isNoteRecord(value: unknown): value is NoteRecord {
  if (value === null || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.value === "string" && typeof record.updatedAt === "string";
}

export default defineTool({
  description:
    "Look up a fact previously saved with the remember tool. Returns found=false when missing.",
  execution: "server",
  effect: "read",
  inputSchema: z.object({
    key: z.string().min(1).max(64),
  }),
  async execute({ key }, ctx) {
    const raw = await ctx.host.kv.get(`note:${key}`);
    if (!isNoteRecord(raw)) {
      return { found: false as const, key };
    }
    return {
      found: true as const,
      key,
      value: raw.value,
      updatedAt: raw.updatedAt,
    };
  },
});
