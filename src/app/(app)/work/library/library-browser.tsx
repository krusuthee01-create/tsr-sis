"use client";
// ค้นหา/กรองคลังแผนและบันทึกหลังสอน (ข้อมูลทั้งช่วงที่เลือกโหลดมาครั้งเดียว กรองในเครื่อง)
import { useMemo, useState } from "react";
import { FileText, FunnelSimple, MagnifyingGlass, X } from "@phosphor-icons/react";
import { StaffAvatar, type AvatarPerson } from "@/components/staff-avatar";
import { withBase } from "@/lib/base-path";
import { WORK_KINDS } from "@/lib/work";

export type LessonItem = {
  id: string; kind: "lesson_plan" | "post_teaching"; year: number; term: number;
  learning_area: string | null; subject_code: string | null; title: string; grade_label: string | null;
  reviewed_at: string | null; staff: AvatarPerson & { id: string }; staff_name: string;
  files: { id: string; name: string }[];
};

const KINDS = ["lesson_plan", "post_teaching"] as const;
const PAGE = 50;
const UNKNOWN = "ไม่ระบุ";
const areaOf = (i: LessonItem) => i.learning_area?.trim() || UNKNOWN;
const gradeKey = (g: string) => { const m = g.match(/^(อ|ป)\.(\d)$/); return m ? (m[1] === "อ" ? 0 : 10) + Number(m[2]) : 100; };
const thaiDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit" }) : null;

export function LibraryBrowser({ items }: { items: LessonItem[] }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]>("lesson_plan");
  const [q, setQ] = useState("");
  const [area, setArea] = useState("");
  const [grade, setGrade] = useState("");
  const [teacher, setTeacher] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const ofKind = useMemo(() => items.filter((i) => i.kind === kind), [items, kind]);
  const counts = useMemo(() => Object.fromEntries(KINDS.map((k) => [k, items.filter((i) => i.kind === k).length])), [items]);
  const areas = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of ofKind) m.set(areaOf(i), (m.get(areaOf(i)) ?? 0) + 1);
    return [...m].sort((a, b) => Number(a[0] === UNKNOWN) - Number(b[0] === UNKNOWN) || b[1] - a[1]);
  }, [ofKind]);
  const grades = useMemo(() => [...new Set(ofKind.map((i) => i.grade_label).filter((g): g is string => Boolean(g)))].sort((a, b) => gradeKey(a) - gradeKey(b)), [ofKind]);
  const teachers = useMemo(() => [...new Map(ofKind.map((i) => [i.staff.id, i.staff_name])).entries()].sort((a, b) => a[1].localeCompare(b[1], "th")), [ofKind]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return ofKind.filter((i) =>
      (!area || areaOf(i) === area) && (!grade || i.grade_label === grade) && (!teacher || i.staff.id === teacher) &&
      (!needle || `${i.title} ${i.subject_code ?? ""}`.toLowerCase().includes(needle)));
  }, [ofKind, q, area, grade, teacher]);

  const active = [area, grade, teacher].filter(Boolean).length;
  const reset = () => { setArea(""); setGrade(""); setTeacher(""); setQ(""); setShown(PAGE); };
  const pick = (fn: (v: string) => void) => (v: string) => { fn(v); setShown(PAGE); };
  const select = "min-h-11 w-full rounded-xl border border-line bg-white px-3 text-[15px]";

  if (!items.length) {
    return <p className="rounded-2xl border-2 border-dashed border-sky-200 bg-white p-8 text-center text-muted">ยังไม่มีแผนหรือบันทึกหลังสอนที่อนุมัติแล้วในช่วงนี้</p>;
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
      <aside className="rounded-2xl bg-white p-4 shadow-[0_2px_12px_rgba(30,58,138,0.07)] lg:sticky lg:top-4">
        <h2 className="font-semibold">จำนวนตามกลุ่มสาระ</h2>
        <ul className="mt-2 grid gap-1">
          {areas.map(([name, n]) => (
            <li key={name}>
              <button type="button" onClick={() => pick(setArea)(area === name ? "" : name)} aria-pressed={area === name}
                className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 text-left text-[15px] ${area === name ? "bg-navy-700 text-white" : "hover:bg-navy-50"}`}>
                <span className="min-w-0 flex-1 leading-snug">{name}</span>
                <span className={`tabular-nums font-semibold ${area === name ? "" : "text-navy-700"}`}>{n}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="min-w-0">
        <div role="tablist" aria-label="ประเภทงาน" className="flex gap-2">
          {KINDS.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k}
              onClick={() => { setKind(k); setArea(""); setGrade(""); setTeacher(""); setShown(PAGE); }}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 font-semibold ${kind === k ? "bg-navy-700 text-white" : "bg-white text-navy-700 hover:bg-navy-50"}`}>
              {WORK_KINDS[k].label} <span className={`rounded-full px-2 text-sm tabular-nums ${kind === k ? "bg-white/20" : "bg-navy-50"}`}>{counts[k]}</span>
            </button>
          ))}
        </div>

        <div className="mt-3 flex gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">ค้นหาชื่อแผน หน่วย หรือรหัสวิชา</span>
            <MagnifyingGlass size={20} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="ค้นหาชื่อแผน หน่วย หรือรหัสวิชา"
              className="min-h-11 w-full rounded-xl border border-line bg-white pl-10 pr-3 text-[15px]" />
          </label>
          <button type="button" onClick={() => setFiltersOpen((o) => !o)} aria-expanded={filtersOpen} aria-controls="lesson-filters"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-line bg-white px-3 font-semibold text-navy-700 md:hidden">
            <FunnelSimple size={20} /> ตัวกรอง{active ? ` (${active})` : ""}
          </button>
        </div>

        <div id="lesson-filters" className={`mt-2 gap-2 md:grid md:grid-cols-3 ${filtersOpen ? "grid" : "hidden"}`}>
          <label><span className="mb-1 block text-sm text-muted">กลุ่มสาระ</span>
            <select value={area} onChange={(e) => pick(setArea)(e.target.value)} className={select}>
              <option value="">ทุกกลุ่มสาระ</option>{areas.map(([n]) => <option key={n} value={n}>{n}</option>)}
            </select></label>
          <label><span className="mb-1 block text-sm text-muted">ระดับชั้น</span>
            <select value={grade} onChange={(e) => pick(setGrade)(e.target.value)} className={select}>
              <option value="">ทุกชั้น</option>{grades.map((g) => <option key={g} value={g}>{g}</option>)}
            </select></label>
          <label><span className="mb-1 block text-sm text-muted">ครูผู้สอน</span>
            <select value={teacher} onChange={(e) => pick(setTeacher)(e.target.value)} className={select}>
              <option value="">ครูทุกคน</option>{teachers.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select></label>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
          <span role="status" data-testid="lesson-count">พบ {list.length} รายการ</span>
          {(active > 0 || q) && <button type="button" onClick={reset} className="inline-flex min-h-11 items-center gap-1 font-semibold text-navy-700"><X size={16} /> ล้างตัวกรอง</button>}
        </div>

        {list.length ? (
          <ul className="mt-1 grid gap-2">
            {list.slice(0, shown).map((i) => (
              <li key={i.id} className="flex flex-wrap items-start gap-3 rounded-2xl bg-white p-3.5 shadow-[0_2px_12px_rgba(30,58,138,0.07)] md:flex-nowrap md:items-center">
                <div className="min-w-0 flex-1 basis-full md:basis-auto">
                  <p className="font-semibold leading-snug">{i.title}</p>
                  <p className="mt-0.5 text-sm text-muted">{[i.subject_code, areaOf(i), i.grade_label, `ภาคเรียน ${i.term}/${i.year}`].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex min-w-0 flex-1 items-center gap-2 md:w-52 md:flex-none">
                  <StaffAvatar person={i.staff} size="sm" />
                  <span className="min-w-0 text-sm leading-snug"><span className="block truncate">{i.staff_name}</span>
                    {thaiDate(i.reviewed_at) && <span className="block text-muted">อนุมัติ {thaiDate(i.reviewed_at)}</span>}</span>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {i.files.length ? i.files.slice(0, 2).map((f, n) => (
                    <a key={f.id} href={withBase(`/work/api/file/${f.id}`)} target="_blank" rel="noopener noreferrer" title={f.name}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-[1.5px] border-navy-700 px-3 font-semibold text-navy-700 hover:bg-navy-50">
                      <FileText size={18} /> {i.files.length > 1 ? `ไฟล์ ${n + 1}` : "เปิดไฟล์"}
                    </a>
                  )) : <span className="text-sm text-muted">ไม่มีไฟล์แนบ</span>}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 rounded-2xl bg-white p-6 text-center text-muted">ไม่พบรายการที่ตรงกับการค้นหา ลองล้างตัวกรอง</p>}

        {list.length > shown && (
          <button type="button" onClick={() => setShown((s) => s + PAGE)} className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-white font-semibold text-navy-700 hover:bg-navy-50">
            แสดงเพิ่ม (เหลือ {list.length - shown} รายการ)
          </button>
        )}
      </section>
    </div>
  );
}
