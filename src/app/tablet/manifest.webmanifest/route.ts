import { buildTabletManifest } from "@/lib/tablet-pwa-policy";

export function GET() {
  return new Response(JSON.stringify(buildTabletManifest()), {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
