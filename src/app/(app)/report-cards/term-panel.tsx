"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Megaphone, EyeSlash, FloppyDisk, Trash } from "@phosphor-icons/react";
import { Button, Field } from "@/components/ui";
import { useToast } from "@/components/toast";
import { publishTerm, removeTermCards, saveTerm } from "./actions";
import type { TermRow } from "./data";

const GRADES = ["อ.1", "อ.2", "อ.3", "ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6"];
const inputCls = "min-h-11 w-full rounded-xl border-[1.5px] border-slate-300 bg-white px-3";

/** แปลง ISO → ค่าใน <input type="datetime-local"> ตามเวลาเครื่อง */
function toLocal(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function TermPanel({ term }: { term: TermRow }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(toLocal(term.open_at));
  const [close, setClose] = useState(toLocal(term.close_at));
  const [note, setNote] = useState(term.note ?? "");
  const [grades, setGrades] = useState<string[]>(term.grades ?? []);
  const published = term.status === "published";

  const save = () => start(async () => {
    const r = await saveTerm({ year: term.year, term: term.term, open_at: open || null, close_at: close || null, grades, note });
    if (r.ok) { toast("บันทึกการตั้งค่าแล้ว"); router.refresh(); } else toast(r.error, "error");
  });
  const publish = (on: boolean) => start(async () => {
    if (!on && !confirm("ยกเลิกการประกาศ? ผู้ปกครองจะดูผลภาคนี้ไม่ได้จนกว่าจะประกาศใหม่")) return;
    const r = await publishTerm(term.id, on);
    if (r.ok) { toast(on ? `ประกาศผลแล้ว ${r.count} คน` : "ยกเลิกการประกาศแล้ว"); router.refresh(); } else toast(r.error, "error");
  });
  const remove = () => start(async () => {
    if (!confirm("ลบผลการเรียนที่นำเข้าของภาคนี้ทั้งหมด? (ความเห็นครูจะหายด้วย)")) return;
    const r = await removeTermCards(term.year, term.term);
    if (r.ok) { toast(`ลบแล้ว ${r.count} คน`); router.refresh(); } else toast(r.error, "error");
  });

  return (
    <details className="mt-3 border-t border-slate-200 pt-3" open={!published}>
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">ตั้งค่าและประกาศผล</summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="เปิดให้ดูตั้งแต่" htmlFor="open_at" hint="เว้นว่าง = เปิดทันทีที่ประกาศ">
          <input id="open_at" type="datetime-local" value={open} onChange={(e) => setOpen(e.target.value)} className={inputCls} />
        </Field>
        <Field label="ปิดการดูเมื่อ" htmlFor="close_at" hint="เว้นว่าง = เปิดตลอด">
          <input id="close_at" type="datetime-local" value={close} onChange={(e) => setClose(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <fieldset className="mt-3">
        <legend className="text-sm font-semibold">ระดับชั้นที่ประกาศ <span className="font-normal text-muted">(ไม่เลือก = ทุกระดับชั้น)</span></legend>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {GRADES.map((g) => {
            const on = grades.includes(g);
            return (
              <label key={g} className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border-[1.5px] px-3 text-sm font-semibold ${on ? "border-[#7A2448] bg-[#7A2448]/10 text-[#7A2448]" : "border-slate-300 bg-white"}`}>
                <input type="checkbox" className="size-4 accent-[#7A2448]" checked={on} onChange={() => setGrades(on ? grades.filter((x) => x !== g) : [...grades, g])} />
                {g}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="mt-3">
        <Field label="ข้อความเมื่อยังไม่เปิด/ปิดแล้ว" htmlFor="note" hint="ผู้ปกครองเห็นข้อความนี้เมื่อเข้าดูนอกช่วงเวลา">
          <input id="note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="เช่น ประกาศผลภาคเรียนที่ 2 วันที่ 1 เม.ย." />
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={save} disabled={pending}><FloppyDisk size={20} /> บันทึกการตั้งค่า</Button>
        {published
          ? <Button variant="secondary" onClick={() => publish(false)} disabled={pending}><EyeSlash size={20} /> ยกเลิกการประกาศ</Button>
          : <Button onClick={() => publish(true)} disabled={pending} style={{ background: "#7A2448" }}><Megaphone size={20} weight="duotone" /> ประกาศผล</Button>}
        <span className="flex-1" />
        {!published && <Button variant="ghost" onClick={remove} disabled={pending} className="!text-red-700"><Trash size={20} /> ลบข้อมูลภาคนี้</Button>}
      </div>
    </details>
  );
}
