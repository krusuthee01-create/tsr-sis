"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { decideResearchRequest } from "../actions";

/** ปุ่มอนุมัติ/ไม่อนุมัติคำขอดาวน์โหลด (ไม่อนุมัติต้องระบุเหตุผล — ผู้ขอเห็นเหตุผลในลิงก์ติดตาม) */
export function DecideButtons({ id, status }: { id: string; status: "pending" | "approved" | "rejected" }) {
  const router = useRouter();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go(s: "approved" | "rejected" | "pending") {
    setBusy(true);
    setError(null);
    const r = await decideResearchRequest(id, s, s === "rejected" ? reason : "");
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setRejecting(false);
    router.refresh();
  }

  if (rejecting) {
    return (
      <div className="flex flex-col gap-2">
        <label htmlFor={`reason-${id}`} className="text-sm font-semibold">เหตุผลที่ไม่อนุมัติ (ผู้ขอจะเห็นข้อความนี้)</label>
        <textarea id={`reason-${id}`} className="field-input w-full" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น ข้อมูลผู้ขอไม่ครบถ้วน กรุณาติดต่อโรงเรียน" />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="danger" disabled={busy || reason.trim().length < 3} onClick={() => go("rejected")}>ยืนยันไม่อนุมัติ</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setRejecting(false)}>ยกเลิก</Button>
        </div>
        {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {status !== "approved" && <Button type="button" variant="success" disabled={busy} onClick={() => go("approved")}>{status === "rejected" ? "เปลี่ยนเป็นอนุมัติ" : "อนุมัติให้ดาวน์โหลด"}</Button>}
        {status === "approved" && <Button type="button" variant="secondary" disabled={busy} onClick={() => go("approved")}>ต่ออายุลิงก์อีก 7 วัน</Button>}
        {status !== "rejected" && <Button type="button" variant="ghost" disabled={busy} className="text-red-700" onClick={() => setRejecting(true)}>{status === "approved" ? "ยกเลิกสิทธิ์" : "ไม่อนุมัติ"}</Button>}
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
