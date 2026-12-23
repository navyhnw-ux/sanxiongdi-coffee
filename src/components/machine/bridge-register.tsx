"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import { getMachineCatalog } from "@/domain/machine-registry";
import { buttonVariants } from "@/components/ui/button";

export function BridgeRegister({ studio }: { studio: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const response = await fetch("/api/machines/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-expected-studio-id": studio },
        body: JSON.stringify(Object.fromEntries(data)),
      });
      const result = await response.json();
      if (!response.ok) {
        setFeedback(result.error?.message ?? "无法登记设备。");
        return;
      }
      setFeedback(`设备已登记。桥接器设备 UUID ${result.value.deviceId}`);
      router.refresh();
    } catch {
      setFeedback("无法登记设备，请检查网络连接。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="border border-border p-3">
      <summary className="cursor-pointer font-medium">登记桥接器</summary>
      <form onSubmit={register} className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        <label>设备品牌
          <select name="brand" className="mt-1 block w-full border border-border bg-bg-elevated p-2" required>
            {getMachineCatalog().filter(entry => entry.id !== "generic-file").map(entry => (
              <option key={entry.id} value={entry.id}>{entry.brand}</option>
            ))}
          </select>
        </label>
        <label>烘豆机编号
          <input name="machineId" maxLength={128} className="mt-1 block w-full border border-border bg-bg-elevated p-2" required />
        </label>
        <label>已配置的桥接账号 UUID
          <input name="deviceUser" maxLength={36} className="mt-1 block w-full border border-border bg-bg-elevated p-2" required />
        </label>
        <div><button className={buttonVariants()} disabled={busy}>登记</button></div>
        <p role="status" className="break-words sm:col-span-3">{feedback}</p>
      </form>
    </details>
  );
}
