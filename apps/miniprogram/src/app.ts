import type { PropsWithChildren } from "react";
import Taro, { useDidShow, useLaunch } from "@tarojs/taro";
import { selectStorefrontEntrance } from "./services/storefront";
import "./app.css";

export default function App({ children }: PropsWithChildren) {
  useLaunch((options) => selectStorefrontEntrance(options.path, options.query ?? {}));
  useDidShow(() => {
    // getEnterOptionsSync includes QR launches while the app is already running.
    if (process.env.TARO_ENV !== "weapp") return;
    const options = Taro.getEnterOptionsSync?.();
    if (options) selectStorefrontEntrance(options.path, options.query ?? {});
  });
  return children;
}
