import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { detailImageManifest } from "../apps/miniprogram/src/domain/detail-media.ts";

const directory = process.argv[2];
if (!directory) throw Error("Usage (Node 22): node --experimental-strip-types scripts/check-v12-detail-media.mjs <local media folder>");

const missing = [];
const invalid = [];
for (const product of detailImageManifest().products) {
  for (const { assetKey } of product.images) {
    try {
      const bytes = await readFile(join(directory, assetKey));
      const webp = bytes.length >= 20 && bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP" && bytes.readUInt32LE(4) === bytes.length - 8;
      if (!webp) invalid.push(assetKey);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      missing.push(assetKey);
    }
  }
}
if (missing.length || invalid.length) {
  for (const path of missing) console.error("Missing", path);
  for (const path of invalid) console.error("Invalid WebP container", path);
  process.exitCode = 1;
} else {
  console.log("42 assigned WebP containers present. Confirm visual content and pricing separately.");
}
