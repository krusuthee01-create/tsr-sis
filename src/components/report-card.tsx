// บัตรรายงานผลการเรียน (ใช้ทั้งหน้าผู้ปกครองและหน้าครูดูตัวอย่าง) · ไม่มี state ใช้ในคอมโพเนนต์เซิร์ฟเวอร์ได้
// แนวคิด: ผลแต่ละรายการอยู่บน "บันได" ของตัวเอง — ป.1–3 บันได 4 ขั้นพร้อมขีดระดับที่คาดหวัง · ป.4–6 ไม้บรรทัดเกรด 0–4 · อนุบาล 3 ขั้น
import { KG_LEVELS, LEVELS_2568, termLabel, type ReportData, type ReportRow } from "@/lib/report-card";

export const REPORT_COLOR = "#7A2448";

export type ReportEntry = {
  year: number; term: number; grade_level: string; classroom: string;
  data: ReportData; comment: string | null; homeroom: string[];
};
export type ReportStudent = { name: string; student_code: string; number: number | null };

const TONE = {
  above: { fg: "#0F7B5F", bg: "#E6F4EF" },
  meets: { fg: "#1D6FA3", bg: "#E7F1F8" },
  near: { fg: "#9A5B00", bg: "#FBF0DC" },
  low: { fg: "#B42318", bg: "#FDECEA" },
  none: { fg: "#64748B", bg: "#F1F5F9" },
} as const;
type Tone = keyof typeof TONE;

const devTone = (d: string): Tone => d === "สูงกว่าเกณฑ์" ? "above" : d === "ตามเกณฑ์" ? "meets" : d ? "near" : "none";
const levelTone = (l: string): Tone => l === "เชี่ยวชาญ" ? "above" : l === "ชำนาญ" ? "meets" : l === "พัฒนา" ? "near" : l === "เริ่มต้น" || l === "ต้องพัฒนา" ? "low" : "none";
function gradeTone(g: string): Tone {
  if (g === "ผ่าน") return "meets";
  if (["0", "ร", "มส", "ไม่ผ่าน"].includes(g)) return "low";
  const n = Number(g);
  if (!Number.isFinite(n)) return "none";
  return n >= 3.5 ? "above" : n >= 2.5 ? "meets" : n >= 1 ? "near" : "low";
}

function Chip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold" style={{ color: TONE[tone].fg, background: TONE[tone].bg }}>
      {children}
    </span>
  );
}

/** บันได 4 ขั้น: ขั้นที่ได้ระบายสี · ขีดเหนือขั้นที่คาดหวัง */
export function LevelLadder({ level, expected, size = "sm" }: { level: string; expected?: string; size?: "sm" | "lg" }) {
  const at = LEVELS_2568.indexOf(level as (typeof LEVELS_2568)[number]);
  const exp = expected ? LEVELS_2568.indexOf(expected as (typeof LEVELS_2568)[number]) : -1;
  const tone = expected ? devTone(at < 0 ? "" : at > exp ? "สูงกว่าเกณฑ์" : at === exp ? "ตามเกณฑ์" : "ควรพัฒนา") : levelTone(level);
  const h = size === "lg" ? [14, 22, 30, 38] : [8, 12, 16, 20];
  const w = size === "lg" ? "w-6" : "w-3";
  return (
    <span className="inline-flex items-end gap-[3px]" role="img"
      aria-label={`ระดับ ${level || "ยังไม่มีผล"}${expected ? ` · ระดับที่คาดหวัง ${expected}` : ""}`}>
      {LEVELS_2568.map((l, i) => (
        <span key={l} className={`relative ${w} rounded-[3px]`}
          style={{ height: h[i], background: i <= at ? TONE[tone].fg : "#E2E8F0", opacity: i <= at && i < at ? 0.55 : 1 }}>
          {i === exp && <span className="absolute -top-[7px] left-1/2 h-[5px] w-[2px] -translate-x-1/2 rounded bg-slate-500" aria-hidden />}
        </span>
      ))}
    </span>
  );
}

/** ไม้บรรทัดเกรด 0–4 */
export function GradeRuler({ grade }: { grade: string }) {
  const n = Number(grade);
  if (!Number.isFinite(n)) return null;
  const tone = gradeTone(grade);
  return (
    <span className="relative inline-block h-2 w-16 rounded-full bg-slate-200 align-middle" role="img" aria-label={`เกรด ${grade} จาก 4`}>
      <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(4, (n / 4) * 100)}%`, background: TONE[tone].fg }} />
      {[1, 2, 3].map((t) => <span key={t} className="absolute inset-y-0 w-px bg-white" style={{ left: `${t * 25}%` }} aria-hidden />)}
    </span>
  );
}

/** ระดับอนุบาล 1–3 */
export function KgSteps({ value }: { value: number | null }) {
  const tone: Tone = value === 3 ? "above" : value === 2 ? "meets" : value === 1 ? "near" : "none";
  return (
    <span className="inline-flex items-end gap-[3px]" role="img" aria-label={value ? `ระดับ ${value} ${KG_LEVELS[value - 1]}` : "ยังไม่มีผล"}>
      {[1, 2, 3].map((i) => (
        <span key={i} className="w-3 rounded-[3px]" style={{ height: 6 + i * 5, background: value && i <= value ? TONE[tone].fg : "#E2E8F0" }} />
      ))}
    </span>
  );
}

const ADVICE: Record<string, string> = {
  "0": "ติดต่อครูประจำวิชาเพื่อสอบแก้ตัว",
  "ร": "ส่งงานหรือสอบให้ครบ แล้วครูจะปรับผลให้",
  "มส": "เวลาเรียนไม่ถึงร้อยละ 80 ติดต่อครูประจำวิชาเพื่อเรียนเพิ่มเติม",
  "ไม่ผ่าน": "ติดต่อครูผู้สอนเพื่อทำกิจกรรมให้ครบ",
  "ต้องพัฒนา": "ติดต่อครูประจำวิชาเพื่อซ่อมเสริม",
  "ควรเสริม": "ฝึกและส่งเสริมด้านนี้ที่บ้านอย่างต่อเนื่อง",
};

function SubjectRow({ row, mode }: { row: ReportRow; mode: ReportData["mode"] }) {
  const meta = [row.credits ? `${row.credits} หน่วยกิต` : null, row.percent != null && !row.passFail ? `ร้อยละ ${row.percent}` : null].filter(Boolean).join(" · ");
  return (
    <li className="flex items-center gap-3 border-t border-slate-100 py-2.5 first:border-t-0 print:py-1">
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-snug text-slate-900">{row.name.replace(/^วิชา/, "")}</p>
        {meta && <p className="text-sm text-slate-500">{meta}</p>}
      </div>
      {row.pending ? (
        <span className="text-sm text-slate-500">ยังไม่บันทึกผล</span>
      ) : row.passFail ? (
        <Chip tone={gradeTone(row.grade)}>{row.grade}</Chip>
      ) : mode === "p13" ? (
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="flex items-center gap-2">
            <span className="text-sm font-semibold" style={{ color: TONE[levelTone(row.level)].fg }}>{row.level || "-"}</span>
            <LevelLadder level={row.level} expected={row.expected} />
          </span>
          {row.development && <span className="text-xs font-medium" style={{ color: TONE[devTone(row.development)].fg }}>{row.development}</span>}
        </div>
      ) : (
        <span className="flex shrink-0 items-center gap-2.5">
          <GradeRuler grade={row.grade} />
          <span className="w-9 text-right font-display text-xl font-semibold tabular-nums" style={{ color: TONE[gradeTone(row.grade)].fg }}>{row.grade}</span>
        </span>
      )}
    </li>
  );
}

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="border-t border-slate-200 px-4 py-4 md:px-6 print:break-inside-avoid print:px-0 print:py-2">
      <div className="mb-1 flex items-baseline gap-2">
        <h3 className="flex-1 font-display text-base font-semibold text-slate-900">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function ReportCard({ student, report }: { student: ReportStudent; report: ReportEntry }) {
  const d = report.data;
  const s = d.summary;
  return (
    <article className="overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[0_2px_14px_rgba(60,20,40,0.08)] print:rounded-none print:shadow-none">
      <header className="relative px-4 pb-4 pt-4 text-white md:px-6 print:bg-white print:px-0 print:text-black" style={{ background: REPORT_COLOR }}>
        <p className="text-sm text-white/80 print:text-black">{termLabel(report.year, report.term)} · {d.curriculum}</p>
        <h2 className="mt-1 font-display text-2xl font-semibold leading-tight">{student.name}</h2>
        <p className="mt-1 text-white/90 print:text-black">
          ชั้น {report.classroom}{student.number ? ` เลขที่ ${student.number}` : ""} · เลขประจำตัว {student.student_code}
        </p>
        {report.homeroom.length > 0 && <p className="mt-0.5 text-sm text-white/80 print:text-black">ครูประจำชั้น {report.homeroom.join(", ")}</p>}
      </header>

      {/* สรุป */}
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3 px-4 py-4 md:px-6 print:px-0">
        {d.mode === "p46" && (
          <div>
            <p className="text-sm text-slate-500">ผลการเรียนเฉลี่ย</p>
            <p className="font-display text-5xl font-semibold leading-none tabular-nums" style={{ color: REPORT_COLOR }}>{s.gpa != null ? s.gpa.toFixed(2) : "-"}</p>
          </div>
        )}
        {d.mode === "p13" && (
          <div>
            <p className="text-sm text-slate-500">ระดับผลการเรียนโดยรวม</p>
            <p className="mt-1 flex items-end gap-3">
              <LevelLadder level={s.level} size="lg" />
              <span className="font-display text-3xl font-semibold leading-none" style={{ color: TONE[levelTone(s.level)].fg }}>{s.level}</span>
            </p>
          </div>
        )}
        {d.mode === "kg" && (
          <div>
            <p className="text-sm text-slate-500">ความสามารถโดยรวม</p>
            <p className="font-display text-3xl font-semibold leading-tight" style={{ color: REPORT_COLOR }}>{s.level}</p>
          </div>
        )}
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
          {s.average != null && d.mode !== "kg" && <div><dt className="inline">ร้อยละเฉลี่ย </dt><dd className="inline font-semibold text-slate-900">{s.average}</dd></div>}
          {d.mode === "p46" && <div><dt className="inline">หน่วยกิตที่ได้ </dt><dd className="inline font-semibold text-slate-900">{s.creditsEarned}/{s.creditsRegistered}</dd></div>}
          {d.mode === "kg" && s.average != null && <div><dt className="inline">คะแนนเฉลี่ย </dt><dd className="inline font-semibold text-slate-900">{s.average} จาก 3</dd></div>}
          {!s.complete && <div className="font-semibold text-amber-800">ผลยังไม่ครบ {s.assessed}/{s.expected} รายการ</div>}
        </dl>
      </div>

      {d.flags.length > 0 && (
        <div className="mx-4 mb-4 rounded-2xl border px-4 py-3 md:mx-6 print:mx-0" style={{ borderColor: d.mode === "kg" ? "#F3D9A4" : "#F5C2BC", background: d.mode === "kg" ? "#FFFAF0" : "#FFF6F5" }}>
          <p className="font-semibold" style={{ color: d.mode === "kg" ? TONE.near.fg : TONE.low.fg }}>
            {d.mode === "kg" ? "ด้านที่ควรส่งเสริมที่บ้าน" : "รายวิชาที่ต้องติดตาม"}
          </p>
          <ul className="mt-1 space-y-1">
            {d.flags.map((f) => (
              <li key={f.name} className="text-slate-800">
                <span className="font-medium">{f.name.replace(/^วิชา/, "")}</span> — {f.grade}
                {ADVICE[f.grade] && <span className="text-slate-600"> · {ADVICE[f.grade]}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {d.mode !== "kg" && d.groups.map((g) => (
        <Section key={g.name} title={g.name}>
          <ul>{g.rows.map((r) => <SubjectRow key={r.code + r.name} row={r} mode={d.mode} />)}</ul>
        </Section>
      ))}

      {d.mode === "kg" && d.kg && d.kg.groups.map((g) => (
        <Section key={g.name} title={g.name} aside={<span className="text-xs text-slate-500">ภาค 1 · ภาค 2</span>}>
          <ul>
            {g.rows.map((r) => (
              <li key={r.code} className="flex items-center gap-3 border-t border-slate-100 py-2 first:border-t-0">
                <span className="min-w-0 flex-1 leading-snug text-slate-800">{r.name}</span>
                <span className="flex shrink-0 items-end gap-3"><KgSteps value={r.t1} /><KgSteps value={r.t2} /></span>
              </li>
            ))}
          </ul>
        </Section>
      ))}

      {d.abilities && (
        <Section title="ความสามารถและพฤติกรรม" aside={<span className="text-xs text-slate-500">ขีดเล็ก = ระดับที่คาดหวัง</span>}>
          <ul>
            {d.abilities.items.map((a) => (
              <li key={a.key} className="border-t border-slate-100 py-2.5 first:border-t-0">
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3">
                    <span className="min-w-0 flex-1 font-medium text-slate-900">{a.name}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-semibold" style={{ color: TONE[levelTone(a.actual)].fg }}>{a.actual}</span>
                      <LevelLadder level={a.actual} expected={a.expected} />
                    </span>
                  </summary>
                  <p className="pb-1 pt-1 text-sm leading-relaxed text-slate-600">{a.behavior}</p>
                </details>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-slate-600">
            กิจกรรมพัฒนาผู้เรียน <b className="text-slate-900">{d.abilities.activityResult}</b> · คุณลักษณะที่พึงประสงค์ <b className="text-slate-900">{d.abilities.desirableResult}</b>
          </p>
        </Section>
      )}

      {report.comment && (
        <Section title="ความเห็นครูประจำชั้น">
          <p className="whitespace-pre-line border-l-4 pl-3 leading-relaxed text-slate-800" style={{ borderColor: REPORT_COLOR }}>{report.comment}</p>
        </Section>
      )}

      {d.mode === "p13" && (
        <p className="border-t border-slate-200 px-4 py-3 text-xs leading-relaxed text-slate-500 md:px-6 print:px-0">
          ระดับผลการเรียน 4 ขั้น: เริ่มต้น · พัฒนา · ชำนาญ · เชี่ยวชาญ — ขีดเล็กเหนือบันไดคือระดับที่หลักสูตรคาดหวังของรายวิชานั้น
        </p>
      )}
    </article>
  );
}
