"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowCounterClockwise, CheckCircle, ArrowBendUpLeft } from "@phosphor-icons/react";
import { Button, Card } from "@/components/ui";
import { reviewAchievement } from "../actions";

/** ผู้ตรวจสอบ: ยืนยัน / ส่งคืนพร้อมเหตุผล / ยกเลิกการยืนยัน */
export function ReviewPanel({ id, status, reviewedText }: { id: string; status: string; reviewedText: string | null }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [back, setBack] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (action: "verify" | "reject" | "reopen") => {
    setErr(null);
    if (action === "reject" && !note.trim()) return setErr("กรุณาระบุเหตุผลที่ส่งคืน เพื่อให้ผู้บันทึกแก้ได้ถูก");
    if (action === "reopen" && !confirm("ยกเลิกการยืนยัน? ผลงานจะกลับไปรอตรวจสอบและไม่นับในรายงานจนกว่าจะยืนยันใหม่")) return;
    start(async () => {
      const r = await reviewAchievement(id, action, note);
      if (!r.ok) return setErr(r.error);
      setNote(""); setBack(false);
      router.refresh();
    });
  };

  if (status === "verified") {
    return (
      <Card className="flex flex-wrap items-center gap-3 border-l-4 border-l-emerald-600">
        <CheckCircle size={28} weight="fill" className="text-emerald-600" />
        <p className="flex-1 font-semibold text-emerald-900">ยืนยันแล้ว{reviewedText ? ` · ${reviewedText}` : ""}</p>
        <Button variant="ghost" onClick={() => run("reopen")} disabled={pending}><ArrowCounterClockwise size={18} /> ยกเลิกการยืนยัน</Button>
        {err && <p role="alert" className="w-full text-red-800">{err}</p>}
      </Card>
    );
  }
  return (
    <Card className="flex flex-col gap-3 border-l-4 border-l-amber-500">
      <p className="font-bold">ตรวจสอบผลงาน</p>
      <p className="text-sm text-muted">เทียบชื่อผลงาน ระดับ ผลที่ได้ วันที่ และรายชื่อกับเกียรติบัตรที่แนบ · ผลงานที่ยืนยันแล้วจึงนับในแดชบอร์ดและรายงาน</p>
      {back && (
        <label className="flex flex-col gap-1 font-semibold">เหตุผลที่ส่งคืน
          <textarea rows={2} maxLength={1000} className="rounded-xl border border-line px-3 py-2 font-normal" placeholder="เช่น วันที่ไม่ตรงกับเกียรติบัตร / ยังไม่ได้แนบเกียรติบัตร" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      )}
      {err && <p role="alert" className="rounded-xl bg-red-50 p-2 text-red-800">{err}</p>}
      <div className="flex flex-wrap gap-2">
        {!back && <Button onClick={() => run("verify")} disabled={pending}><CheckCircle size={20} /> ยืนยันผลงาน</Button>}
        {back
          ? <><Button variant="danger" onClick={() => run("reject")} disabled={pending}><ArrowBendUpLeft size={20} /> ส่งคืนให้แก้ไข</Button><Button variant="ghost" onClick={() => setBack(false)}>ยกเลิก</Button></>
          : status !== "rejected" && <Button variant="secondary" onClick={() => setBack(true)} disabled={pending}><ArrowBendUpLeft size={20} /> ส่งคืนให้แก้ไข</Button>}
      </div>
    </Card>
  );
}
