import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

type NoteRecord = {
  value: string;
  updatedAt: string;
};

export default defineTool({
  description:
    "Save a short fact the user wants remembered across turns. Use a short stable key.",
  execution: "server",
  effect: "idempotent",
  inputSchema: z.object({
    key: z
      .string()
      .min(1)
      .max(64)
      .describe("Stable slug, e.g. preferred-language or project-name"),
    value: z.string().min(1).max(500),
  }),
  async execute({ key, value }, ctx) {
    const record: NoteRecord = {
      value,
      updatedAt: new Date().toISOString(),
    };
    await ctx.host.kv.put(`note:${key}`, record);
    return { saved: true as const, key, updatedAt: record.updatedAt };
  },
});
