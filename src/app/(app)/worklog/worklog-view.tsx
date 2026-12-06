"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DownloadSimple, Trash } from "@phosphor-icons/react";
import { Button, Card, EmptyState, Field, Stat } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { downloadXlsx } from "@/lib/excel";
import { formatThaiDate } from "@/lib/thai-date";
import { ThaiDateInput } from "@/components/thai-date-input";
import { LOG_CATEGORY } from "@/lib/tasks";

export type LogRow = { id: string; log_date: string; category: string; detail: string; hours: number | null; task_id: string | null; tasks: { title: string } | null };
type Opt = { id: string; name: string };

const input = "min-h-[2.875rem] w-full rounded-xl border-[1.5px] border-slate-300 bg-white px-3 text-base";

export function WorklogView({ logs, today, own, isDirector, staffId, ownerName, staff, terms, term, tasks }: {
  logs: LogRow[]; today: string; own: boolean; isDirector: boolean; staffId: string; ownerName: string;
  staff: Opt[]; terms: { id: string; label: string }[]; term: string; tasks: { id: string; title: string }[];
}) {
  const router = useRouter();
  const go = (p: { staff?: string; term?: string }) => {
    const s = new URLSearchParams();
    const st = p.staff ?? (own ? "" : staffId);
    if (st) s.set("staff", st);
    s.set("term", p.term ?? term);
    router.push(`/worklog?${s}`);
  };
  const hours = logs.reduce((s, l) => s + (Number(l.hours) || 0), 0);
  const byCat = Object.keys(LOG_CATEGORY).map((k) => ({ k, n: logs.filter((l) => l.category === k).length, h: logs.filter((l) => l.category === k).reduce((s, l) => s + (Number(l.hours) || 0), 0) }));
  const termLabel = terms.find((t) => t.id === term)?.label ?? "";

  function exportXlsx() {
    const rows: (string | number | null)[][] = [
      [`บันทึกการปฏิบัติงาน ${ownerName}`], [termLabel], [],
      ["วันที่", "ประเภท", "รายละเอียด", "ชั่วโมง", "งานที่ได้รับมอบหมาย"],
      ...logs.slice().reverse().map((l) => [formatThaiDate(l.log_date), LOG_CATEGORY[l.category] ?? l.category, l.detail, l.hours != null ? Number(l.hours) : null, l.tasks?.title ?? null]),
      [], ["สรุปตามประเภท", "", "จำนวนครั้ง", "ชั่วโมง"],
      ...byCat.filter((c) => c.n).map((c) => [LOG_CATEGORY[c.k], "", c.n, c.h]),
      ["รวม", "", logs.length, hours],
    ];
    downloadXlsx(`บันทึกการปฏิบัติงาน-${ownerName}-${term}`, [{ name: "บันทึกการปฏิบัติงาน", rows, widths: [14, 26, 60, 9, 34] }]);
  }

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        {isDirector && (
          <label className="flex min-w-60 flex-1 flex-col gap-1 text-sm font-semibold">ครู
            <select className={input} value={own ? "" : staffId} onChange={(e) => go({ staff: e.target.value })}>
              <option value="">ของฉัน</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
        <label className="flex min-w-48 flex-col gap-1 text-sm font-semibold">ภาคเรียน
          <select className={input} value={term} onChange={(e) => go({ term: e.target.value })}>
            {terms.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <Button variant="secondary" onClick={exportXlsx} disabled={!logs.length}><DownloadSimple size={20} weight="bold" /> ส่งออก Excel</Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="บันทึกทั้งหมด" value={logs.length} tone="green" />
        <Stat label="ชั่วโมงรวม" value={hours.toLocaleString("th-TH", { maximumFractionDigits: 1 })} tone="blue" />
        <Stat label="พัฒนาตนเอง (ชม.)" value={byCat.find((c) => c.k === "development")!.h} tone="amber" />
        <Stat label="PLC (ชม.)" value={byCat.find((c) => c.k === "plc")!.h} tone="gray" />
      </div>

      {own && <AddLog today={today} tasks={tasks} staffId={staffId} />}

      {logs.length === 0 ? (
        <EmptyState title="ยังไม่มีบันทึกในภาคเรียนนี้">{own ? "บันทึกงานที่ทำในแต่ละวันไว้ เมื่อถึงรอบ วPA ส่งออกเป็น Excel ได้ทันที" : "ครูท่านนี้ยังไม่ได้บันทึก"}</EmptyState>
      ) : (
        <Card>
          <ul className="flex flex-col divide-y divide-line">
            {logs.map((l) => <LogItem key={l.id} l={l} own={own} />)}
          </ul>
        </Card>
      )}
    </>
  );
}

function LogItem({ l, own }: { l: LogRow; own: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <li className="flex items-start gap-3 py-2.5">
      <div className="w-24 shrink-0 text-sm text-muted">{formatThaiDate(l.log_date)}</div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-lime-800">{LOG_CATEGORY[l.category] ?? l.category}{l.hours != null ? ` · ${Number(l.hours)} ชม.` : ""}</p>
        <p className="whitespace-pre-wrap">{l.detail}</p>
        {l.tasks && <p className="text-sm text-muted">งาน: {l.tasks.title}</p>}
      </div>
      {own && (
        <button type="button" aria-label="ลบบันทึก" disabled={pending} className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"
          onClick={() => confirm("ลบบันทึกนี้?") && start(async () => { await supabaseBrowser().from("work_logs").delete().eq("id", l.id); router.refresh(); })}>
          <Trash size={20} />
        </button>
      )}
    </li>
  );
}

function AddLog({ today, tasks, staffId }: { today: string; tasks: { id: string; title: string }[]; staffId: string }) {
  const router = useRouter();
  const blank = { log_date: today, category: "teaching", detail: "", hours: "", task_id: "" };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();
  const set = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setOk(false); };

  function save() {
    setErr(null);
    if (!f.detail.trim()) return setErr("กรุณาบันทึกรายละเอียดงาน");
    const h = f.hours ? Number(f.hours) : null;
    if (h != null && !(h > 0 && h <= 24)) return setErr("ชั่วโมงต้องอยู่ระหว่าง 0.5–24");
    start(async () => {
      const { error } = await supabaseBrowser().from("work_logs").insert({
        staff_id: staffId, log_date: f.log_date, category: f.category, detail: f.detail.trim(), hours: h, task_id: f.task_id || null,
      });
      if (error) return setErr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
      setF({ ...blank, log_date: f.log_date, category: f.category }); setOk(true);
      router.refresh();
    });
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">เพิ่มบันทึก</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="วันที่" htmlFor="w-date" required><ThaiDateInput id="w-date" max={today} value={f.log_date} onChange={(d) => set({ log_date: d })} quick /></Field>
        <Field label="ประเภทงาน" htmlFor="w-cat" required>
          <select id="w-cat" className={input} value={f.category} onChange={(e) => set({ category: e.target.value })}>
            {Object.entries(LOG_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="จำนวนชั่วโมง" htmlFor="w-hours"><input id="w-hours" type="number" inputMode="decimal" min={0.5} max={24} step={0.5} className={input} value={f.hours} onChange={(e) => set({ hours: e.target.value })} /></Field>
      </div>
      {f.category === "assigned" && tasks.length > 0 && (
        <Field label="งานที่ได้รับมอบหมาย" htmlFor="w-task">
          <select id="w-task" className={input} value={f.task_id} onChange={(e) => set({ task_id: e.target.value })}>
            <option value="">— ไม่ระบุ —</option>
            {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </Field>
      )}
      <Field label="รายละเอียด" htmlFor="w-detail" required>
        <textarea id="w-detail" rows={3} maxLength={2000} className={`${input} py-2`} value={f.detail} onChange={(e) => set({ detail: e.target.value })} placeholder="เช่น สอนชดเชย ป.1/1 เรื่องการบวกเลข / อบรมออนไลน์หลักสูตร…" />
      </Field>
      {err && <p role="alert" className="font-medium text-red-700">{err}</p>}
      {ok && <p role="status" className="font-medium text-green-700">บันทึกแล้ว</p>}
      <div><Button onClick={save} disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึก"}</Button></div>
    </Card>
  );
}
