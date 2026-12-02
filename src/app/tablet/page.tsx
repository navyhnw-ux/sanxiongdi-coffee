import { redirect } from "next/navigation";

/** 转到 scope 内的启动页，避免 `/tablet/` 被框架 308 回不带斜杠的地址后离开 Service Worker。 */
export default function TabletPage() {
  redirect("/tablet/home");
}
