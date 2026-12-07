"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle } from "@phosphor-icons/react";
import { Button } from "@/components/ui";
import { acknowledgeResult } from "../../../actions";

export function AcknowledgeButton({ year }: { year: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-end gap-1">
      <Button disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        const r = await acknowledgeResult(year).catch(() => ({ ok: false as const, error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }));
        setBusy(false);
        if (!r.ok) return setError(r.error);
        router.refresh();
      }}><CheckCircle size={20} /> {busy ? "กำลังบันทึก…" : "รับทราบผลการประเมิน"}</Button>
      {error && <span role="alert" className="text-sm font-semibold text-red-700">{error}</span>}
    </span>
  );
}
