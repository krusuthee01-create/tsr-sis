"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field } from "@/components/ui";
import { hhmm } from "@/lib/supervision";
import { saveBooking, type BookingInput } from "./actions";

export type Opt = { id: string; name: string };
export type ClassroomOpt = { id: number; grade: string; room: number };
export type SubjectOpt = { id: number; code: string; name: string; grade: string | null; learning_area: string | null };
export type AssignmentOpt = { staff_id: string; classroom_id: number; subject_id: number };
export type PeriodOpt = { no: number; start_time: string; end_time: string };

export type BookingFormInit = {
  staff_id: string; obs_date: string; period: string; start_time: string; end_time: string;
  classroom_id: string; room_label: string; subject_id: string; subject_label: string; learning_area: string; topic: string;
  supervisor_id: string; admin_note: string;
};

/** ฟอร์มจองนิเทศ — ครูจองของตนเอง · ผู้ประสานงานจองแทนครูและเลือกผู้นิเทศได้ (= อนุมัติทันที) */
export function BookingForm({ id, initial, coordinator, myId, today, teachers, supervisors, classrooms, subjects, assignments, periods }: {
  id: string | null; initial: BookingFormInit; coordinator: boolean; myId: string; today: string;
  teachers: Opt[]; supervisors: Opt[]; classrooms: ClassroomOpt[]; subjects: SubjectOpt[]; assignments: AssignmentOpt[]; periods: PeriodOpt[];
}) {
  const router = useRouter();
  const [f, setF] = useState<BookingFormInit>(initial);
  const [customRoom, setCustomRoom] = useState(Boolean(initial.room_label && !initial.classroom_id));
  const [customSubject, setCustomSubject] = useState(Boolean(initial.subject_label && !initial.subject_id));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<BookingFormInit>) => setF((x) => ({ ...x, ...p }));
  const input = "field-input w-full";
  const teacherId = coordinator ? f.staff_id : myId;

  const room = classrooms.find((c) => String(c.id) === f.classroom_id);
  // รายวิชาที่ครูสอนห้องนี้ (จากตารางครูผู้สอน) ขึ้นก่อน ตามด้วยรายวิชาของระดับชั้นนี้
  const subjectChoices = useMemo(() => {
    const mine = new Set(assignments.filter((a) => a.staff_id === teacherId && String(a.classroom_id) === f.classroom_id).map((a) => a.subject_id));
    const own = subjects.filter((s) => mine.has(s.id));
    const grade = room ? subjects.filter((s) => s.grade === room.grade && !mine.has(s.id)) : [];
    return { own, grade };
  }, [assignments, subjects, teacherId, f.classroom_id, room]);
  const myRooms = useMemo(() => new Set(assignments.filter((a) => a.staff_id === teacherId).map((a) => a.classroom_id)), [assignments, teacherId]);
  const sortedRooms = useMemo(() => [...classrooms].sort((a, b) => Number(myRooms.has(b.id)) - Number(myRooms.has(a.id))), [classrooms, myRooms]);

  function pickRoom(v: string) {
    if (v === "__custom") { setCustomRoom(true); set({ classroom_id: "", room_label: "" }); return; }
    setCustomRoom(false);
    const c = classrooms.find((x) => String(x.id) === v);
    set({ classroom_id: v, room_label: c ? `${c.grade}/${c.room}` : "", subject_id: "", subject_label: customSubject ? f.subject_label : "" });
  }
  function pickSubject(v: string) {
    if (v === "__custom") { setCustomSubject(true); set({ subject_id: "", subject_label: "", learning_area: "" }); return; }
    setCustomSubject(false);
    const s = subjects.find((x) => String(x.id) === v);
    set({ subject_id: v, subject_label: s ? `${s.code} ${s.name}` : "", learning_area: s?.learning_area ?? "" });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (coordinator && !f.staff_id) return setError("กรุณาเลือกครูผู้รับการนิเทศ");
    if (!f.obs_date) return setError("กรุณาเลือกวันที่นิเทศ");
    if (!coordinator && f.obs_date < today) return setError("จองวันที่ย้อนหลังไม่ได้");
    const dow = new Date(f.obs_date + "T00:00:00").getDay();
    if (dow === 0 || dow === 6) return setError("วันที่เลือกเป็นวันเสาร์/อาทิตย์");
    if (!f.period) return setError("กรุณาเลือกคาบ");
    if (f.period === "0" && (!f.start_time || !f.end_time || f.end_time <= f.start_time)) return setError("กรุณาระบุเวลาเริ่ม–สิ้นสุด (นอกคาบเรียน)");
    if (!f.room_label.trim()) return setError("กรุณาเลือกชั้น/ห้อง");
    if (!f.subject_label.trim()) return setError("กรุณาเลือกหรือระบุรายวิชา");
    if (coordinator && f.supervisor_id && f.supervisor_id === f.staff_id) return setError("ผู้นิเทศต้องไม่ใช่ครูผู้รับการนิเทศ");
    setError(null);
    setBusy(true);
    const payload: BookingInput = { ...f, staff_id: coordinator ? f.staff_id : undefined, supervisor_id: coordinator ? f.supervisor_id : undefined };
    const res = await saveBooking(id, payload);
    if (!res.ok) { setBusy(false); return setError(res.error); }
    router.push(`/supervision/${res.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Card className="flex flex-col gap-4">
        {coordinator && (
          <Field label="ครูผู้รับการนิเทศ" htmlFor="s-teacher" required>
            <select id="s-teacher" className={input} value={f.staff_id} onChange={(e) => set({ staff_id: e.target.value })}>
              <option value="">— เลือกครู —</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="วันที่นิเทศ" htmlFor="s-date" required hint={coordinator ? "ผู้ประสานงานบันทึกย้อนหลังได้" : "จองล่วงหน้า ไม่รวมเสาร์–อาทิตย์และวันหยุด"}>
            <input id="s-date" type="date" className={input} value={f.obs_date} min={coordinator ? undefined : today} onChange={(e) => set({ obs_date: e.target.value })} />
          </Field>
          <Field label="คาบ" htmlFor="s-period" required>
            <select id="s-period" className={input} value={f.period} onChange={(e) => set({ period: e.target.value })}>
              <option value="">— เลือกคาบ —</option>
              {periods.map((p) => <option key={p.no} value={String(p.no)}>คาบ {p.no} ({hhmm(p.start_time)}–{hhmm(p.end_time)} น.)</option>)}
              <option value="0">นอกคาบเรียน (ระบุเวลาเอง)</option>
            </select>
          </Field>
        </div>
        {f.period === "0" && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="เวลาเริ่ม" htmlFor="s-start" required><input id="s-start" type="time" className={input} value={f.start_time} onChange={(e) => set({ start_time: e.target.value })} /></Field>
            <Field label="เวลาสิ้นสุด" htmlFor="s-end" required><input id="s-end" type="time" className={input} value={f.end_time} onChange={(e) => set({ end_time: e.target.value })} /></Field>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ชั้น/ห้อง" htmlFor="s-room" required hint={myRooms.size ? "ห้องที่สอนอยู่ขึ้นก่อน" : undefined}>
            <select id="s-room" className={input} value={customRoom ? "__custom" : f.classroom_id} onChange={(e) => pickRoom(e.target.value)}>
              <option value="">— เลือกห้อง —</option>
              {sortedRooms.map((c) => <option key={c.id} value={String(c.id)}>{c.grade}/{c.room}{myRooms.has(c.id) ? " ★" : ""}</option>)}
              <option value="__custom">อื่นๆ (พิมพ์เอง)</option>
            </select>
            {customRoom && <input id="s-room-text" className={`${input} mt-2`} placeholder="เช่น ห้องคอมพิวเตอร์ ป.4" value={f.room_label} onChange={(e) => set({ room_label: e.target.value })} maxLength={60} />}
          </Field>
          <Field label="รายวิชา" htmlFor="s-subject" required>
            <select id="s-subject" className={input} value={customSubject ? "__custom" : f.subject_id} onChange={(e) => pickSubject(e.target.value)}>
              <option value="">— เลือกรายวิชา —</option>
              {subjectChoices.own.length > 0 && (
                <optgroup label="วิชาที่สอนห้องนี้">{subjectChoices.own.map((s) => <option key={s.id} value={String(s.id)}>{s.code} {s.name}</option>)}</optgroup>
              )}
              {subjectChoices.grade.length > 0 && (
                <optgroup label={`รายวิชาของ ${room?.grade ?? ""}`}>{subjectChoices.grade.map((s) => <option key={s.id} value={String(s.id)}>{s.code} {s.name}</option>)}</optgroup>
              )}
              <option value="__custom">อื่นๆ (พิมพ์เอง)</option>
            </select>
            {customSubject && <input id="s-subject-text" className={`${input} mt-2`} placeholder="เช่น สาระการเรียนรู้ เรื่องราวเกี่ยวกับตัวเด็ก" value={f.subject_label} onChange={(e) => set({ subject_label: e.target.value })} maxLength={200} />}
          </Field>
        </div>
        <Field label="หน่วย / เรื่องที่สอน" htmlFor="s-topic" hint="ไม่บังคับ">
          <input id="s-topic" className={input} value={f.topic} onChange={(e) => set({ topic: e.target.value })} maxLength={300} />
        </Field>
      </Card>

      {coordinator && (
        <Card className="flex flex-col gap-4">
          <Field label="ผู้นิเทศ" htmlFor="s-sup" hint={supervisors.length ? "เลือกแล้ว = อนุมัติทันที · เว้นว่าง = รออนุมัติ" : "ยังไม่ได้ตั้งรายชื่อผู้นิเทศของปีนี้ (นิเทศภายใน › ตั้งค่า)"}>
            <select id="s-sup" className={input} value={f.supervisor_id} onChange={(e) => set({ supervisor_id: e.target.value })}>
              <option value="">— ยังไม่มอบหมาย —</option>
              {supervisors.filter((s) => s.id !== f.staff_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="หมายเหตุจากผู้ประสานงาน" htmlFor="s-note">
            <input id="s-note" className={input} value={f.admin_note} onChange={(e) => set({ admin_note: e.target.value })} maxLength={1000} />
          </Field>
        </Card>
      )}

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" disabled={busy}>{busy ? "กำลังบันทึก…" : id ? "บันทึกการแก้ไข" : "ส่งคำขอจองนิเทศ"}</Button>
        <Button variant="secondary" size="lg" onClick={() => router.back()} disabled={busy}>ยกเลิก</Button>
      </div>
    </form>
  );
}
