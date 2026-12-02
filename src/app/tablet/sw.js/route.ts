import { buildTabletServiceWorkerSource } from "@/lib/tablet-pwa-policy";

export function GET() {
  return new Response(buildTabletServiceWorkerSource(), {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
    },
  });
}
