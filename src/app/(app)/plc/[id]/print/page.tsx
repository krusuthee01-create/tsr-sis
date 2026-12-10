import { notFound } from "next/navigation";
import { getSettings, supabaseServer } from "@/lib/supabase/server";
import { PrintButton } from "@/components/export-button";
import { LinkButton } from "@/components/ui";
import { fullName } from "@/lib/domain";
import { formatThaiDate } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { PLAN_CHECK, PLC_ITEMS, TOPIC_TYPES, durationText, plcImageSrc } from "@/lib/plc";
import { PLC_COLS, signedUrls } from "../../data";

export const metadata = { title: "บันทึกกิจกรรม PLC" };

const AREA_OFFICE = "สำนักงานเขตพื้นที่การศึกษาประถมศึกษาแพร่ เขต 1";
type Name = { prefix: string | null; first_name: string; last_name: string | null; position?: string | null; saraban_role?: string | null };
type Rec = Record<string, unknown> & {
  id: string; term: number; year: number; act_date: string; start_time: string | null; end_time: string | null; hours: number | null;
  round_no: number | null; learning_area: string | null; group_name: string; title: string; topic_type: string; location: string | null;
  model_name: string | null; subject_label: string | null; class_label: string | null; lesson_topic: string | null; plan_check: Record<string, string> | null;
  photos: string[]; created_by: string | null; recorder_position: string | null; status: string; certified_by: string | null; certified_at: string | null;
};

const dots = (n = 24) => ".".repeat(n);
const bkk = (ts: string) => new Date(new Date(ts).getTime() + 7 * 3600_000).toISOString().slice(0, 10);

/** แบบบันทึกกิจกรรม PLC (A4) ตามแบบฟอร์มของโรงเรียน — พิมพ์ / บันทึก PDF */
export default async function PrintPlc({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [settings, { data }, { data: mem }] = await Promise.all([
    getSettings(),
    sb.from("plc_records").select(PLC_COLS).eq("id", id).maybeSingle(),
    sb.from("plc_members").select("seq, name, role").eq("plc_id", id).order("seq"),
  ]);
  if (!data) notFound();
  const r = data as unknown as Rec;
  const ids = [r.created_by, r.certified_by].filter((x): x is string => Boolean(x));
  const [{ data: people }, urls] = await Promise.all([
    ids.length ? sb.from("staff").select("id, prefix, first_name, last_name, position, saraban_role").in("id", ids) : Promise.resolve({ data: [] }),
    signedUrls(sb, r.photos),
  ]);
  const byId = new Map(((people ?? []) as (Name & { id: string })[]).map((p) => [p.id, p]));
  const recorder = r.created_by ? byId.get(r.created_by) : undefined;
  const certifier = r.certified_by ? byId.get(r.certified_by) : undefined;
  const school = settings?.school_name ?? "โรงเรียน";
  const director = settings?.director_name ?? "";
  const members = (mem ?? []) as { seq: number; name: string; role: string | null }[];
  const rows = [...members, ...Array.from({ length: Math.max(0, 5 - members.length) }, () => null)];
  const dur = durationText(r.start_time, r.end_time, r.hours);
  const t = TOPIC_TYPES[r.topic_type] ?? TOPIC_TYPES.other;
  const photos = r.photos.map((p) => plcImageSrc(p, urls)).filter(Boolean).slice(0, 6);
  const cell = "border border-black px-2 py-1";
  const val = (v: React.ReactNode) => <span className="border-b border-dotted border-black px-1 font-semibold">{v}</span>;
  // ผู้รับรอง: ผู้ที่รับรองในระบบ (ถ้าไม่ใช่ ผอ.) หรือผู้อำนวยการ
  const certName = certifier ? fullName(certifier) : director;
  const certIsDirector = !certifier || certifier.saraban_role === "director" || certName === director;

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{r.status === "certified" ? "ขนาด A4 — เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์ได้" : r.status === "draft" ? "บันทึกยังเป็นร่าง" : "ยังไม่ได้รับรอง — พิมพ์ได้ ลงนามรับรองบนกระดาษได้"}</p>
        <div className="flex gap-2">
          <LinkButton href={`/plc/${id}`} variant="ghost">กลับ</LinkButton>
          <PrintButton label="พิมพ์ / บันทึกเป็น PDF" />
        </div>
      </div>
      <article className="bg-white p-4 text-[15px] leading-relaxed text-black shadow sm:p-[15mm] print:p-0 print:shadow-none">
        <header className="mb-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/icons/logo.png")} alt="" className="mx-auto mb-1 size-16" />
          <h1 className="text-lg font-bold">บันทึกกิจกรรมชุมชนแห่งการเรียนรู้ทางวิชาชีพ</h1>
          <p className="font-semibold">(Professional Learning Community Logbook : PLC)</p>
          <p>กลุ่มสาระการเรียนรู้ {val(r.learning_area || dots())}</p>
          <p>{school} {AREA_OFFICE}</p>
          {r.status === "draft" && <p className="font-bold text-red-700">(ร่าง)</p>}
        </header>

        <div className="flex flex-col gap-1">
          <p>ชื่อกลุ่ม {val(r.group_name)} วัน/เดือน/ปี : {val(formatThaiDate(r.act_date, "long"))} รวมระยะเวลาทั้งสิ้น {val(dur ? dur.h : dots(6))} ชั่วโมง {val(dur ? dur.m : dots(6))} นาที</p>
          <p>ชื่อ-สกุล ผู้บันทึก {val(recorder ? fullName(recorder) : dots(40))}</p>
          <p>จำนวนครูที่เข้าร่วมกิจกรรม {val(members.length || dots(6))} คน โดยมีรายชื่อและบทบาทต่อกิจกรรม ดังนี้</p>
          <p>ครั้งที่ {val(r.round_no ?? dots(6))} ภาคเรียนที่ {val(`${r.term}/${r.year}`)} เริ่มเวลา {val(r.start_time?.slice(0, 5) ?? dots(8))} น. เสร็จสิ้นเวลา {val(r.end_time?.slice(0, 5) ?? dots(8))} น. สถานที่ประชุม {val(r.location || dots(30))}</p>
        </div>

        <table className="my-3 w-full border-collapse">
          <thead>
            <tr><th className={`${cell} w-12`}>ที่</th><th className={cell}>ชื่อ-สกุล</th><th className={`${cell} w-40`}>บทบาทหน้าที่</th><th className={`${cell} w-40`}>ลายมือชื่อ</th></tr>
          </thead>
          <tbody>
            {rows.map((m, i) => (
              <tr key={i} className="break-inside-avoid"><td className={`${cell} text-center`}>{i + 1}.</td><td className={cell}>{m?.name ?? " "}</td><td className={cell}>{m?.role ?? ""}</td><td className={`${cell} h-9`} /></tr>
            ))}
          </tbody>
        </table>

        <p className="mb-2">ชื่อกิจกรรม {val(r.title)} <span className="text-[13px]">({t.label})</span></p>
        {t.lesson && (r.model_name || r.subject_label || r.lesson_topic) && (
          <p className="mb-2">{t.supervision ? "ครูผู้รับการนิเทศ" : "ครูต้นแบบ (Model Teacher)"} {val(r.model_name || "-")} รายวิชา {val(r.subject_label || "-")}{r.class_label ? <> ชั้น {val(r.class_label)}</> : null} เรื่อง {val(r.lesson_topic || "-")}</p>
        )}

        {PLC_ITEMS.map((it) => (
          <section key={it.key} className="mb-2">
            <h2 className="font-bold">{it.no}. {it.label}</h2>
            <p className="whitespace-pre-wrap pl-6">{(r[it.key] as string | null)?.trim() || dots(80)}</p>
            {it.key === "activity" && t.lesson && r.plan_check && Object.keys(r.plan_check).length > 0 && (
              <table className="mt-2 w-full border-collapse text-[14px]">
                <thead><tr><th className={`${cell} w-10`}>ที่</th><th className={cell}>รายการพิจารณาแผนการจัดการเรียนรู้</th><th className={cell}>ข้อสังเกต</th></tr></thead>
                <tbody>{PLAN_CHECK.map((l, i) => <tr key={i} className="break-inside-avoid"><td className={`${cell} text-center`}>{i + 1}</td><td className={cell}>{l}</td><td className={cell}>{r.plan_check?.[String(i)] || "-"}</td></tr>)}</tbody>
              </table>
            )}
          </section>
        ))}

        <section className="mb-2 break-inside-avoid">
          <h2 className="font-bold">7. รูปภาพประกอบข้อมูล / อื่น ๆ</h2>
          {photos.length > 0 ? (
            <>
              <p className="my-1 text-center font-bold">ภาพประกอบการประชุมทีม PLC</p>
              <div className="grid grid-cols-2 gap-3">
                {photos.map((src, i) => (
                  <figure key={i} className="break-inside-avoid">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`ภาพประกอบ ${i + 1}`} referrerPolicy="no-referrer" className="aspect-[4/3] w-full border border-black object-cover" />
                  </figure>
                ))}
              </div>
            </>
          ) : <p className="pl-6">-</p>}
        </section>

        <div className="mt-8 grid grid-cols-2 gap-6 text-center break-inside-avoid">
          <div>
            <p>ลงชื่อ{dots(36)}ผู้บันทึก</p>
            <p>({recorder ? fullName(recorder) : dots(36)})</p>
            <p>ตำแหน่ง {r.recorder_position || recorder?.position || "ครู"}</p>
          </div>
          <div>
            <p>ลงชื่อ{dots(36)}ผู้รับรอง</p>
            <p>({certName || dots(36)})</p>
            <p>ตำแหน่ง {certIsDirector ? `ผู้อำนวยการ${school}` : certifier?.position || dots(30)}</p>
            {r.status === "certified" && r.certified_at && <p className="text-[13px]">รับรองในระบบเมื่อ {formatThaiDate(bkk(r.certified_at), "long")}</p>}
          </div>
        </div>
      </article>
    </div>
  );
}
