"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { explainDomainError, explainHttpFailure } from "@/lib/domain-errors";

export function PublishVersionButton({ versionId }: { versionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPublish() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/recipes/versions/${versionId}/publish`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(
          explainDomainError(json.error?.code, json.error?.message) ||
            explainHttpFailure(res.status),
        );
        return;
      }
      router.refresh();
    } catch {
      setError(explainHttpFailure(500));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? (
        <FormAlert tone="danger" title="发布失败">
          {error}
        </FormAlert>
      ) : null}
      <Button
        type="button"
        size="sm"
        className="min-h-11"
        disabled={busy}
        onClick={() => void onPublish()}
      >
        {busy ? <Loader2 className="animate-spin" /> : null}
        发布版本
      </Button>
    </div>
  );
}
