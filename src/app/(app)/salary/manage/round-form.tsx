"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "@phosphor-icons/react";
import { Button, Field } from "@/components/ui";
import { useToast } from "@/components/toast";
import { saveRound } from "../actions";

const input = "h-12 w-full rounded-xl border-[1.5px] border-slate-300 bg-white px-3";

/** สร้างรอบใหม่: ปีงบประมาณ + ครั้งที่ (วันที่มีผลคำนวณให้) */
export function NewRoundForm({ defaultYear, taken }: { defaultYear: number; taken: string[] }) {
  const [year, setYear] = useState(defaultYear);
  const [round, setRound] = useState(taken.includes(`${defaultYear}-1`) ? 2 : 1);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const dup = taken.includes(`${year}-${round}`);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await saveRound(null, { fiscal_year: year, round });
      if (!res.ok) { toast(res.error, "error"); return; }
      router.push(`/salary/manage/${res.id}`);
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <div className="w-40">
        <Field label="ปีงบประมาณ" htmlFor="fy">
          <input id="fy" type="number" inputMode="numeric" min={2560} max={2700} className={input} value={year}
            onChange={(e) => setYear(Number(e.target.value))} />
        </Field>
      </div>
      <div className="w-56">
        <Field label="ครั้งที่" htmlFor="rd">
          <select id="rd" className={input} value={round} onChange={(e) => setRound(Number(e.target.value))}>
            <option value={1}>ครั้งที่ 1 (1 เมษายน)</option>
            <option value={2}>ครั้งที่ 2 (1 ตุลาคม)</option>
          </select>
        </Field>
      </div>
      <Button type="submit" disabled={pending || dup}><Plus size={20} weight="bold" /> {dup ? "มีรอบนี้แล้ว" : pending ? "กำลังสร้าง…" : "สร้างรอบ"}</Button>
    </form>
  );
}
