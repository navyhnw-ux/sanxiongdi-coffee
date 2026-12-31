"use client";

import { useEffect, useState } from "react";

const labels = {
  registered: "登记设备",
  first_seen: "首次收到心跳",
  resumed: "恢复心跳",
  disabled: "停用设备",
  enabled: "启用设备",
};

type Entry = { event: keyof typeof labels; occurred_at: string };

export function BridgeHistory({ device, studio }: { device: string; studio: string }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Entry[]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ device });
    async function load() {
      try {
        const response = await fetch(`/api/machines/history?${query}`, {
          signal: controller.signal,
          headers: { "x-expected-studio-id": studio },
        });
        if (!response.ok) throw new Error("连接记录不可用");
        const body = await response.json() as { value: Entry[] };
        if (!controller.signal.aborted) {
          setEntries(body.value);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setEntries(undefined);
          setFailed(true);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [device, studio, open]);

  return (
    <details onToggle={event => setOpen(event.currentTarget.open)} className="text-sm">
      <summary className="cursor-pointer">连接记录</summary>
      {failed && <p role="status">暂时无法读取连接记录。请重新展开重试。</p>}
      {!failed && entries === undefined && open && <p role="status">正在加载连接记录。</p>}
      {entries?.length === 0 && <p>暂时没有连接事件。</p>}
      {!!entries?.length && (
        <ul className="divide-y divide-border">
          {entries.map((entry, index) => (
            <li key={entry.occurred_at + ":" + index} className="flex flex-wrap justify-between gap-2 py-1">
              <span>{labels[entry.event]}</span>
              <time dateTime={entry.occurred_at}>{new Date(entry.occurred_at).toLocaleString("zh-CN")}</time>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
