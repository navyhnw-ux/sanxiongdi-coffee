import { notFound } from "next/navigation";
export const runtime = "nodejs";

import fs from "node:fs";
import path from "node:path";
import { jsonOk } from "@/lib/api";

/** 演示用 Artisan fixture，明确标注 isDemo */
export async function GET() {
  if (process.env.NODE_ENV !== "development") notFound();
  const filename = "artisan-ethiopia-sidama-demo.tsv";
  const filePath = path.join(process.cwd(), "fixtures/curves", filename);
  const text = fs.readFileSync(filePath, "utf8");
  return jsonOk({
    filename,
    text,
    isDemo: true as const,
    label: "演示数据",
  });
}
