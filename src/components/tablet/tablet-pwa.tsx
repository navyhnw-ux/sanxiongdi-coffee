"use client";

import { useEffect, useState } from "react";
import {
  TABLET_PWA_VERSION,
  TABLET_SW_PATH,
  TABLET_SW_SCOPE,
  cachesToClear,
} from "@/lib/tablet-pwa-policy";

async function deleteTabletCaches() {
  if (!("caches" in window)) return;
  const keys = await caches.keys();
  await Promise.all(cachesToClear(keys).map((key) => caches.delete(key)));
}

export async function clearTabletStaticCaches(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    await deleteTabletCaches();
    if (!("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration(TABLET_SW_SCOPE);
    registration?.active?.postMessage({ type: "CLEAR_CACHES" });
    registration?.waiting?.postMessage({ type: "CLEAR_CACHES" });
  } catch {
    // 清缓存失败不能挡住工作室切换。业务数据本来就不进 Cache Storage。
  }
}

export function TabletPwaStatus() {
  const [updateReady, setUpdateReady] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      const timer = window.setTimeout(() => {
        setNote("这个浏览器没有 Service Worker。iPad 仍可用 Safari 的分享菜单添加到主屏幕。");
      }, 0);
      return () => window.clearTimeout(timer);
    }

    let cancelled = false;
    const expectedScope = new URL(TABLET_SW_SCOPE, window.location.origin).href;

    navigator.serviceWorker
      .register(TABLET_SW_PATH, { scope: TABLET_SW_SCOPE, updateViaCache: "none" })
      .then((registration) => {
        if (cancelled) return;
        if (registration.scope !== expectedScope) {
          void registration.unregister();
          setNote("壳的控制范围不是 /tablet/，已取消注册。");
          return;
        }
        const watch = (worker: ServiceWorker | null) => {
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              setUpdateReady(true);
            }
          });
        };
        watch(registration.installing);
        if (registration.waiting && navigator.serviceWorker.controller) {
          setUpdateReady(true);
        }
        registration.addEventListener("updatefound", () => {
          watch(registration.installing);
        });
      })
      .catch(() => {
        if (!cancelled) setNote("平板壳没有注册成功。页面仍可在线阅读，只是没有安装更新提示。");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function refreshShell() {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration(TABLET_SW_SCOPE);
      const waiting = registration?.waiting;
      if (!waiting) {
        window.location.reload();
        return;
      }
      await new Promise<void>((resolve) => {
        const onChange = () => {
          navigator.serviceWorker.removeEventListener("controllerchange", onChange);
          resolve();
        };
        navigator.serviceWorker.addEventListener("controllerchange", onChange);
        waiting.postMessage({ type: "SKIP_WAITING" });
      });
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }

  async function clearCaches() {
    setBusy(true);
    try {
      await clearTabletStaticCaches();
      setNote("已清除本机静态缓存。没有删除云端批次，也没有留下身份数据。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-b border-border px-[var(--tablet-pad)] py-3">
      <p className="text-xs text-text-tertiary">
        壳版本 <span className="font-num tabular-nums">{TABLET_PWA_VERSION}</span>
        。只缓存图标和清单，不缓存登录和业务数据。
      </p>
      {updateReady ? (
        <p className="text-sm text-foreground">平板壳有新版本。刷新后才会换成这一版。</p>
      ) : null}
      {note ? <p className="text-sm text-text-secondary">{note}</p> : null}
      <div className="flex flex-wrap gap-2">
        {updateReady ? (
          <button
            type="button"
            className="min-h-11 rounded-lg border border-border bg-bg-elevated px-4 text-sm"
            disabled={busy}
            onClick={() => void refreshShell()}
          >
            {busy ? "正在刷新壳" : "刷新壳"}
          </button>
        ) : null}
        <button
          type="button"
          className="min-h-11 rounded-lg border border-border bg-bg-elevated px-4 text-sm"
          disabled={busy}
          onClick={() => void clearCaches()}
        >
          清除静态缓存
        </button>
      </div>
    </div>
  );
}

export function TabletInstallGuide() {
  return (
    <section
      aria-label="添加到主屏幕"
      className="flex flex-col gap-3 border border-border bg-bg-elevated p-4"
    >
      <h2 className="text-base font-medium">添加到主屏幕</h2>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-text-secondary">
        <li>在 iPad 上用 Safari 打开这个平板跟随页。</li>
        <li>点分享。</li>
        <li>点「添加到主屏幕」。</li>
      </ol>
      <p className="text-sm leading-relaxed text-text-secondary">
        从主屏幕打开会进入平板跟随，不会打开电脑工作台首页。其他浏览器和其他系统的菜单位置不一样，不能把这三步当成它们也一样。
      </p>
      <p className="text-sm leading-relaxed text-text-secondary">
        这一版必须有网络才能读取批次、曲线和库存。不能离线写入，也不能在没网时修改批次或库存。这不是 App Store 应用，也不是完全离线的工作端。
      </p>
    </section>
  );
}
