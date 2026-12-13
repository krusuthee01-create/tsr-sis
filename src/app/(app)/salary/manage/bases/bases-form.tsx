"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FloppyDisk } from "@phosphor-icons/react";
import { Button, Card } from "@/components/ui";
import { useToast } from "@/components/toast";
import type { SalaryBase } from "@/lib/salary";
import { saveBases, type BaseInput } from "../../actions";

const FIELDS: [keyof SalaryBase, string][] = [
  ["upper_min", "ช่วงบน ตั้งแต่"], ["upper_max", "ถึง (ขั้นสูง)"], ["upper_base", "ฐานช่วงบน"],
  ["lower_min", "ช่วงล่าง ตั้งแต่"], ["lower_max", "ถึง"], ["lower_base", "ฐานช่วงล่าง"],
];

export function BasesForm({ initial }: { initial: SalaryBase[] }) {
  const [rows, setRows] = useState(initial);
  const [source, setSource] = useState(initial[0]?.source ?? "");
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();

  const set = (rank: string, k: keyof SalaryBase, v: string) =>
    setRows((rs) => rs.map((r) => (r.rank === rank ? { ...r, [k]: Number(v) } : r)));

  const save = () => start(async () => {
    const payload: BaseInput[] = rows.map((r) => ({
      rank: r.rank, lower_min: r.lower_min, lower_max: r.lower_max, lower_base: r.lower_base,
      upper_min: r.upper_min, upper_max: r.upper_max, upper_base: r.upper_base, source,
    }));
    const res = await saveBases(payload);
    if (!res.ok) { toast(res.error, "error"); return; }
    toast("บันทึกฐานในการคำนวณแล้ว", "success");
    router.refresh();
  });

  return (
    <Card className="!p-0">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead className="bg-slate-50 text-left text-muted">
            <tr>
              <th className="px-3 py-2 font-semibold">อันดับ</th>
              {FIELDS.map(([k, l]) => <th key={k} className="px-1 py-2 text-right font-semibold">{l}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rank} className="border-t border-line">
                <th scope="row" className="px-3 py-2 text-left font-display text-base font-semibold">{r.rank}</th>
                {FIELDS.map(([k, l]) => (
                  <td key={k} className="px-1 py-2">
                    <input aria-label={`${r.rank} ${l}`} type="number" step="10" min={0} inputMode="numeric"
                      className={`h-10 w-full rounded-lg border-[1.5px] border-slate-300 px-2 text-right tabular-nums ${k.endsWith("base") ? "bg-[#F0F7F6] font-semibold" : "bg-white"}`}
                      value={r[k] as number} onChange={(e) => set(r.rank, k, e.target.value)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-3 border-t border-line p-4">
        <label className="min-w-[16rem] flex-1 text-sm">ที่มาของตัวเลข
          <input className="mt-1 h-11 w-full rounded-lg border-[1.5px] border-slate-300 bg-white px-2" value={source} onChange={(e) => setSource(e.target.value)} />
        </label>
        <Button onClick={save} disabled={pending}><FloppyDisk size={20} weight="duotone" /> {pending ? "กำลังบันทึก…" : "บันทึก"}</Button>
      </div>
    </Card>
  );
}
