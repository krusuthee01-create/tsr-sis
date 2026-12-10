"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SealCheck } from "@phosphor-icons/react";
import { Button, Card } from "@/components/ui";
import { certifyPlc } from "../actions";

/** แผงรับรองบันทึก PLC สำหรับผู้อำนวยการ หัวหน้าฝ่ายวิชาการ ผู้ดูแลระบบ */
export function CertifyPanel({ id, status, certifiedText }: { id: string; status: string; certifiedText: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const run = (on: boolean) => {
    if (!on && !confirm("ยกเลิกการรับรองบันทึกนี้? ผู้บันทึกจะแก้ไขได้อีกครั้ง")) return;
    setErr(null);
    start(async () => {
      const r = await certifyPlc(id, on);
      if (!r.ok) return setErr(r.error);
      router.refresh();
    });
  };
  return (
    <Card className={`no-print flex flex-wrap items-center gap-3 border-2 ${status === "certified" ? "border-emerald-300" : "border-amber-300"}`}>
      <SealCheck size={32} weight="duotone" className={status === "certified" ? "text-emerald-600" : "text-amber-600"} />
      <div className="min-w-48 flex-1">
        {status === "certified" ? (
          <><p className="font-bold text-emerald-800">รับรองแล้ว</p>{certifiedText && <p className="text-sm text-muted">{certifiedText}</p>}</>
        ) : status === "draft" ? (
          <><p className="font-bold">ยังเป็นร่าง</p><p className="text-sm text-muted">ผู้บันทึกยังไม่ได้ส่ง — รับรองได้ แต่ควรรอให้ส่งก่อน</p></>
        ) : (
          <><p className="font-bold text-amber-800">รอรับรอง</p><p className="text-sm text-muted">ตรวจบันทึกแล้วกดรับรอง ผู้บันทึกจะได้รับแจ้งเตือน และแก้ไขไม่ได้อีก</p></>
        )}
        {err && <p role="alert" className="mt-1 font-medium text-red-700">{err}</p>}
      </div>
      {status === "certified"
        ? <Button variant="ghost" onClick={() => run(false)} disabled={pending}>ยกเลิกการรับรอง</Button>
        : <Button onClick={() => run(true)} disabled={pending}><SealCheck size={20} /> {pending ? "กำลังรับรอง…" : "รับรองบันทึก"}</Button>}
    </Card>
  );
}
