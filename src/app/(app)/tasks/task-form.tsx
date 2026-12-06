"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field } from "@/components/ui";
import { saveTask, type TaskInput } from "./actions";
import { ThaiDateInput } from "@/components/thai-date-input";

export type StaffOpt = { id: string; name: string };
export type GroupOpt = { id: number; name: string; head: string | null };

const input = "min-h-[2.875rem] w-full rounded-xl border-[1.5px] border-slate-300 bg-white px-3 text-base";

/** ผอ. สร้าง/แก้ไขงาน: ชื่อ รายละเอียด ฝ่าย ความเร่งด่วน กำหนดส่ง และผู้รับผิดชอบ (หลายคนได้) */
export function TaskForm({ initial, staff, groups }: { initial: TaskInput; staff: StaffOpt[]; groups: GroupOpt[] }) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const picked = new Set(f.staff);
  const shown = useMemo(() => {
    const k = q.trim().replace(/\s+/g, "");
    return k ? staff.filter((s) => s.name.replace(/\s+/g, "").includes(k)) : staff;
  }, [q, staff]);
  const toggle = (id: string) => setF({ ...f, staff: picked.has(id) ? f.staff.filter((x) => x !== id) : [...f.staff, id] });
  const group = groups.find((g) => g.id === f.group);

  function submit() {
    setError(null);
    if (!f.title.trim()) return setError("กรุณาใส่ชื่องาน");
    if (!f.staff.length) return setError("กรุณาเลือกผู้รับผิดชอบอย่างน้อย 1 คน");
    start(async () => {
      const r = await saveTask(f);
      if (!r.ok) return setError(r.error);
      router.push(`/tasks/${r.id}`);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Field label="ชื่องาน" htmlFor="t-title" required>
        <input id="t-title" className={input} maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="เช่น ส่งแผนการจัดการเรียนรู้ภาคเรียนที่ 2" />
      </Field>
      <Field label="รายละเอียด / สิ่งที่ต้องส่ง" htmlFor="t-detail">
        <textarea id="t-detail" rows={4} className={`${input} py-2`} value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="ฝ่าย" htmlFor="t-group">
          <select id="t-group" className={input} value={f.group ?? ""} onChange={(e) => setF({ ...f, group: e.target.value ? Number(e.target.value) : null })}>
            <option value="">— ไม่ระบุ —</option>
            {groups.map((g) => <option key={g.id} value={g.id}>ฝ่าย{g.name}</option>)}
          </select>
        </Field>
        <Field label="กำหนดส่ง" htmlFor="t-due" hint="เว้นว่างได้ถ้าไม่มีกำหนด">
          <ThaiDateInput id="t-due" value={f.due ?? ""} onChange={(d) => setF({ ...f, due: d || null })} clearable placeholder="ไม่กำหนด" />
        </Field>
        <Field label="ความเร่งด่วน" htmlFor="t-pri">
          <select id="t-pri" className={input} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
            <option value="normal">ปกติ</option>
            <option value="urgent">ด่วน</option>
          </select>
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-semibold">ผู้รับผิดชอบ <span className="text-red-600">*</span> <span className="font-normal text-muted">(เลือกแล้ว {f.staff.length} คน)</span></legend>
        <div className="flex flex-wrap gap-2">
          {group?.head && !picked.has(group.head) && (
            <Button size="sm" variant="secondary" onClick={() => toggle(group.head!)}>+ หัวหน้าฝ่าย{group.name}</Button>
          )}
          {f.staff.map((id) => (
            <button key={id} type="button" onClick={() => toggle(id)} className="rounded-full bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white" aria-label={`เอาออก ${staff.find((s) => s.id === id)?.name}`}>
              {staff.find((s) => s.id === id)?.name ?? "?"} ✕
            </button>
          ))}
        </div>
        <input aria-label="ค้นหาครู" className={input} placeholder="ค้นหาชื่อครู" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="grid max-h-72 gap-1 overflow-y-auto rounded-xl border border-line bg-white p-2 sm:grid-cols-2">
          {shown.map((s) => (
            <label key={s.id} className="flex min-h-[2.5rem] cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-slate-50">
              <input type="checkbox" className="size-5" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
              <span>{s.name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p role="alert" className="font-medium text-red-700">{error}</p>}
      <div className="flex gap-2">
        <Button onClick={submit} disabled={pending}>{pending ? "กำลังบันทึก…" : f.id ? "บันทึกการแก้ไข" : "มอบหมายงานและแจ้งเตือน"}</Button>
        <Button variant="ghost" onClick={() => router.back()}>ยกเลิก</Button>
      </div>
    </div>
  );
}
