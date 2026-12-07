import { notFound } from "next/navigation";
import { getSettings, supabaseServer } from "@/lib/supabase/server";
import { PrintButton } from "@/components/export-button";
import { formatThaiDate } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { periodText, type Question, type Section } from "@/lib/supervision";
import { fullName, type StaffName } from "../../../work/data";
import { photoSrc, type SupFileRow } from "../../photo-src";

export const metadata = { title: "แบบบันทึกการนิเทศชั้นเรียน" };

type Ev = {
  status: string; supervisor_name: string | null; questions: Question[]; scores: Record<string, number>; sections: Section[];
  raw_score: number | null; max_score: number | null; percent: number | null; rating: string | null;
  strengths: string | null; improvements: string | null; suggestions: string | null; legacy_format: boolean;
  published_at: string | null; acknowledged_at: string | null; teacher_note: string | null;
};
type B = {
  id: string; year: number; term: number; obs_date: string; period: number | null; start_time: string | null; end_time: string | null;
  room_label: string; subject_label: string; learning_area: string | null; topic: string | null;
  teacher: (StaffName & { position: string | null; academic_rank: string | null; learning_area: string | null }) | null;
  supervisor: StaffName | null;
};

const bkk = (ts: string | null) => (ts ? new Date(new Date(ts).getTime() + 7 * 3600_000).toISOString().slice(0, 10) : null);

/** แบบบันทึกการนิเทศการจัดการเรียนรู้ในชั้นเรียน (A4) + หน้าภาพกิจกรรม — พิมพ์ / บันทึก PDF */
export default async function PrintSupervision({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [settings, { data: row }, { data: ev }, { data: files }] = await Promise.all([
    getSettings(),
    sb.from("supervision_bookings").select("id, year, term, obs_date, period, start_time, end_time, room_label, subject_label, learning_area, topic, " +
      "teacher:staff!supervision_bookings_staff_id_fkey(prefix, first_name, last_name, position, academic_rank, learning_area), " +
      "supervisor:staff!supervision_bookings_supervisor_id_fkey(prefix, first_name, last_name)").eq("id", id).maybeSingle(),
    sb.from("supervision_evaluations").select("status, supervisor_name, questions, scores, sections, raw_score, max_score, percent, rating, strengths, improvements, suggestions, legacy_format, published_at, acknowledged_at, teacher_note").eq("booking_id", id).maybeSingle(),
    sb.from("supervision_files").select("id, kind, name, drive_file_id, external_url").eq("booking_id", id).eq("kind", "photo").order("created_at"),
  ]);
  if (!row || !ev) notFound();
  const b = row as unknown as B;
  const e = ev as Ev;
  const photos = (files ?? []) as SupFileRow[];
  const school = settings?.school_name ?? "โรงเรียน";
  const director = settings?.director_name ?? "";
  const teacher = fullName(b.teacher);
  const supName = e.supervisor_name || fullName(b.supervisor) || "";
  const topics = [...new Set(e.questions.map((q) => q.topic))];
  const cell = "border border-black px-2 py-1";
  const info: [string, string][] = [
    ["ผู้รับการนิเทศ", teacher],
    ["ตำแหน่ง", [b.teacher?.position, b.teacher?.academic_rank].filter(Boolean).join(" ") || "ครู"],
    ["กลุ่มสาระการเรียนรู้", b.learning_area || b.teacher?.learning_area || "-"],
    ["รายวิชา / ชั้น", `${b.subject_label} / ${b.room_label}`],
    ["หน่วย / เรื่อง", b.topic || "-"],
    ["วันที่นิเทศ", `${formatThaiDate(b.obs_date, "long")} · ${periodText(b.period, b.start_time, b.end_time)}`],
    ["ผู้นิเทศ", supName || "-"],
  ];

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{e.status === "draft" ? "ผลยังเป็นร่าง — ประกาศผลก่อนพิมพ์ฉบับจริง" : "ขนาด A4 — เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์ได้"}</p>
        <PrintButton label="พิมพ์ / บันทึกเป็น PDF" />
      </div>
      <article className="bg-white p-4 text-[14px] sm:p-[15mm] leading-snug text-black shadow print:p-0 print:shadow-none">
        <header className="mb-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/icons/logo.png")} alt="" className="mx-auto mb-1 size-16" />
          <h1 className="text-lg font-bold">แบบบันทึกการนิเทศการจัดการเรียนรู้ในชั้นเรียน</h1>
          <p>{school} · ภาคเรียนที่ {b.term} ปีการศึกษา {b.year}</p>
          {e.status === "draft" && <p className="mt-1 font-bold text-red-700">(ร่าง)</p>}
        </header>

        <table className="mb-4 w-full border-collapse">
          <tbody>
            {info.map(([k, v]) => (
              <tr key={k}><th className={`${cell} w-40 bg-slate-100 text-left font-semibold print:bg-transparent`}>{k}</th><td className={cell}>{v}</td></tr>
            ))}
          </tbody>
        </table>

        <p className="mb-1 font-bold">ตอนที่ 1 ผลการสังเกตการจัดการเรียนรู้ <span className="font-normal">(5 = ดีมาก · 4 = ดี · 3 = ปานกลาง · 2 = พอใช้ · 1 = ปรับปรุง)</span></p>
        <div className="mb-4 overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[30rem] border-collapse text-[13px] print:min-w-0">
          <thead>
            <tr className="bg-slate-100 print:bg-transparent">
              <th className={`${cell} w-12`}>ข้อ</th><th className={cell}>รายการประเมิน</th>
              {[5, 4, 3, 2, 1].map((n) => <th key={n} className={`${cell} w-8 text-center`}>{n}</th>)}
            </tr>
          </thead>
          <tbody>
            {topics.map((t, ti) => {
              const qs = e.questions.filter((q) => q.topic === t);
              const sec = e.sections.find((s) => s.topic === t);
              return [
                <tr key={`t${ti}`} className="break-inside-avoid"><td className={`${cell} font-bold`} colSpan={7}>ด้านที่ {ti + 1} {t}</td></tr>,
                ...qs.map((q) => (
                  <tr key={q.id} className="break-inside-avoid">
                    <td className={`${cell} text-center`}>{q.id}</td><td className={cell}>{q.sub}</td>
                    {[5, 4, 3, 2, 1].map((n) => <td key={n} className={`${cell} text-center`}>{e.scores[q.id] === n ? "✓" : ""}</td>)}
                  </tr>
                )),
                sec ? (
                  <tr key={`s${ti}`}><td className={`${cell} text-right`} colSpan={2}>รวมด้านที่ {ti + 1}</td><td className={`${cell} text-center font-semibold`} colSpan={5}>{sec.score}/{sec.max} ({sec.percent ?? "-"}%)</td></tr>
                ) : null,
              ];
            })}
            <tr className="font-bold">
              <td className={`${cell} text-right`} colSpan={2}>คะแนนรวม</td>
              <td className={`${cell} text-center`} colSpan={5}>{e.raw_score ?? "-"}/{e.max_score ?? "-"}</td>
            </tr>
          </tbody>
        </table>
        </div>

        <p className="mb-4 break-inside-avoid">
          <b>สรุปผล</b> ร้อยละ <b>{e.percent ?? "-"}</b> · ระดับคุณภาพ <b>{e.rating ?? "-"}</b>
          {e.legacy_format && <span className="text-[12px]"> (แบบประเมินรูปแบบเดิม)</span>}
        </p>

        <p className="mb-1 font-bold">ตอนที่ 2 ความคิดเห็นของผู้นิเทศ</p>
        <table className="mb-4 w-full border-collapse">
          <tbody>
            {([["จุดเด่น", e.strengths], ["จุดที่ควรพัฒนา", e.improvements], ["ข้อเสนอแนะ", e.suggestions]] as const).map(([k, v]) => (
              <tr key={k} className="break-inside-avoid"><th className={`${cell} w-40 align-top text-left font-semibold`}>{k}</th><td className={`${cell} min-h-12 whitespace-pre-line`}>{v || "-"}</td></tr>
            ))}
            {e.acknowledged_at && (
              <tr className="break-inside-avoid"><th className={`${cell} align-top text-left font-semibold`}>ครูผู้รับการนิเทศ</th>
                <td className={`${cell} whitespace-pre-line`}>รับทราบผลเมื่อ {formatThaiDate(bkk(e.acknowledged_at), "long")}{e.teacher_note ? `\nแนวทางพัฒนา: ${e.teacher_note}` : ""}</td></tr>
            )}
          </tbody>
        </table>

        <div className="mt-8 grid grid-cols-3 gap-4 text-center break-inside-avoid">
          {[[teacher, "ผู้รับการนิเทศ"], [supName, "ผู้นิเทศ"], [director, `ผู้อำนวยการ${school}`]].map(([n, r], i) => (
            <div key={i}>
              <div className="mb-1 border-b border-dotted border-black pt-10" />
              <p>({n || "................................"})</p>
              <p className="text-[13px]">{r}</p>
            </div>
          ))}
        </div>

        {photos.length > 0 && (
          <section className="mt-8 break-before-page print:mt-0">
            <h2 className="mb-1 text-center text-lg font-bold">ภาพกิจกรรมการนิเทศ</h2>
            <p className="mb-3 text-center">{teacher} · {b.subject_label} {b.room_label} · {formatThaiDate(b.obs_date, "long")}</p>
            <div className="grid grid-cols-2 gap-3">
              {photos.slice(0, 6).map((f, i) => (
                <figure key={f.id} className="break-inside-avoid">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoSrc(f, 1000)} alt={`ภาพกิจกรรม ${i + 1}`} referrerPolicy="no-referrer" className="aspect-[4/3] w-full border border-black object-cover" />
                  <figcaption className="mt-1 text-center text-[12px]">ภาพที่ {i + 1}</figcaption>
                </figure>
              ))}
            </div>
            {photos.length > 6 && <p className="mt-2 text-center text-[12px]">แสดง 6 จาก {photos.length} ภาพ</p>}
          </section>
        )}
      </article>
    </div>
  );
}
