import { detailImageManifest } from "../../../../../../../apps/miniprogram/src/domain/detail-media";
import { jsonOk } from "@/lib/api";

export function GET() {
  const response = jsonOk(detailImageManifest(process.env.TARO_APP_DETAIL_ROOT));
  response.headers.set("Cache-Control", "public, max-age=60");
  return response;
}
