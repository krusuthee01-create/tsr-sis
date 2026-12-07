import { notFound } from "next/navigation";
import { getSettings, supabaseServer } from "@/lib/supabase/server";
import { PrintButton } from "@/components/export-button";
import { formatThaiDate } from "@/lib/thai-date";
import { fullName, type StaffName } from "../../data";
import { TrainingReport } from "./training-report";

export const metadata = { title: "บันทึกข้อความขออนุมัติ" };

const bkkDate = (ts: string | null) => (ts ? new Date(new Date(ts).getTime() + 7 * 3600_000).toISOString().slice(0, 10) : null);

/** บันทึกข้อความขออนุมัติใช้แผนฯ พร้อมความเห็นและผลการพิจารณาของผู้อำนวยการ (พิมพ์ A4 / บันทึก PDF) */
export default async function PrintWork({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const [settings, { data: w }] = await Promise.all([
    getSettings(),
    sb.from("work_submissions").select("*, staff:staff!work_submissions_staff_id_fkey(prefix, first_name, last_name, position, academic_rank)").eq("id", id).maybeSingle(),
  ]);
  if (!w || (w.kind !== "lesson_plan" && w.kind !== "teaching_media" && w.kind !== "research" && w.kind !== "training")) notFound();
  if (w.kind === "training") {
    const { data: files } = await sb.from("work_files").select("id, name, drive_file_id, external_url").eq("submission_id", id).order("created_at");
    return (
      <div className="mx-auto max-w-[210mm]">
        <div className="no-print mb-3 flex justify-end"><PrintButton label="พิมพ์ / บันทึกเป็น PDF" /></div>
        <TrainingReport w={w as never} files={files ?? []} school={settings?.school_name ?? "โรงเรียน"} directorName={w.reviewed_by_name || settings?.director_name || ""} />
      </div>
    );
  }
  const media = w.kind === "teaching_media";
  const research = w.kind === "research";
  const what = media ? "สื่อการจัดการเรียนรู้" : research ? "งานวิจัยในชั้นเรียน" : "แผนการจัดการเรียนรู้";
  const staff = w.staff as (StaffName & { position: string | null; academic_rank: string | null }) | null;
  const review = (w.review ?? {}) as Record<string, string>;
  const approved = w.status === "approved";
  const school = settings?.school_name ?? "โรงเรียน";
  const director = w.reviewed_by_name || settings?.director_name || "";
  const row = "grid grid-cols-[9rem_1fr] border border-slate-400 [&>*]:p-2 [&>*:first-child]:border-r [&>*:first-child]:border-slate-400 [&>*:first-child]:font-semibold";

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-3 flex justify-end"><PrintButton label="พิมพ์ / บันทึกเป็น PDF" /></div>
      <article className="bg-white p-[18mm] text-[15px] leading-relaxed text-black shadow print:p-0 print:shadow-none">
        <h1 className="mb-4 text-center text-2xl font-bold">บันทึกข้อความ</h1>
        <p><b>ส่วนราชการ</b> {school}</p>
        <p><b>เรื่อง</b> {research ? `ขออนุมัติใช้งานวิจัยในชั้นเรียน เรื่อง ${w.title}` : media ? `ขออนุมัติใช้สื่อการจัดการเรียนรู้ เรื่อง ${w.title}` : `ขออนุมัติใช้แผนการจัดการเรียนรู้ ภาคเรียนที่ ${w.term}/${w.year}`}</p>
        <hr className="my-3 border-black" />
        <p className="mb-2"><b>เรียน</b> ผู้อำนวยการ{school}</p>
        <p className="mb-3 indent-12">
          ด้วยข้าพเจ้า <b>{fullName(staff)}</b> ตำแหน่ง {[staff?.position, staff?.academic_rank].filter(Boolean).join(" ") || "ครู"} ได้จัดทำ{research ? `รายงานการวิจัยในชั้นเรียน เพื่อแก้ปัญหาและพัฒนาผู้เรียน ภาคเรียนที่ ${w.term}/${w.year} และเผยแพร่ในคลังวิจัยของโรงเรียน` : media ? `สื่อการจัดการเรียนรู้ เพื่อใช้ประกอบการจัดกิจกรรมการเรียนรู้ให้แก่นักเรียน ภาคเรียนที่ ${w.term}/${w.year} และเผยแพร่ในคลังสื่อการเรียนรู้ของโรงเรียน` : "แผนการจัดการเรียนรู้"} รายละเอียดดังนี้
        </p>
        <div className="mb-3 flex flex-col [&>div+div]:border-t-0">
          <div className={row}><span>กลุ่มสาระการเรียนรู้</span><span>{w.learning_area ?? "-"}</span></div>
          {research ? (
            <>
              <div className={row}><span>ชื่องานวิจัย</span><span>{w.title}</span></div>
              <div className={row}><span>ประเภท / ระดับชั้น</span><span>{[w.media_type, w.grade_label].filter(Boolean).join(" / ") || "-"}</span></div>
            </>
          ) : media ? (
            <>
              <div className={row}><span>ชื่อสื่อ</span><span>{w.title}</span></div>
              <div className={row}><span>ประเภท / ระดับชั้น</span><span>{[w.media_type, w.grade_label].filter(Boolean).join(" / ") || "-"}</span></div>
              {w.media_url && <div className={row}><span>ลิงก์สื่อ</span><span className="break-all">{w.media_url}</span></div>}
            </>
          ) : (
            <>
              <div className={row}><span>รหัสวิชา / ระดับชั้น</span><span>{[w.subject_code, w.grade_label].filter(Boolean).join(" / ") || "-"}</span></div>
              <div className={row}><span>รายวิชา / หน่วย</span><span>{w.title}</span></div>
            </>
          )}
          <div className={row}><span>วันที่ส่ง</span><span>{formatThaiDate(bkkDate(w.submitted_at), "long")}</span></div>
        </div>
        <p className="mb-8 indent-12">จึงเรียนมาเพื่อโปรดพิจารณาตรวจสอบและอนุมัติให้ใช้{what}ดังกล่าว</p>
        <div className="mb-6 ml-auto w-72 text-center">
          <div className="mb-1 border-b border-dotted border-black pt-8" />
          <p>({fullName(staff)})</p><p>ครูผู้สอน / ผู้เสนอ</p>
        </div>
        <h2 className="mb-2 font-bold">ความเห็นและข้อเสนอแนะของผู้บริหารสถานศึกษา</h2>
        <div className="mb-4 flex flex-col [&>div+div]:border-t-0">
          {review.strength && <div className={row}><span>จุดเด่น</span><span className="whitespace-pre-line">{review.strength}</span></div>}
          {review.development && <div className={row}><span>จุดที่ควรพัฒนา</span><span className="whitespace-pre-line">{review.development}</span></div>}
          <div className={row}><span>ข้อเสนอแนะ</span><span className="whitespace-pre-line">{review.suggestion || "-"}</span></div>
        </div>
        <div className="ml-auto w-80 text-center">
          <p className="mb-1 text-left font-bold">คำสั่ง / ผลการพิจารณาของผู้อำนวยการสถานศึกษา</p>
          <p className="mb-6 text-left">[{approved ? " ✓ " : "   "}] {media || research ? "อนุมัติให้ใช้และเผยแพร่ได้" : "อนุมัติให้ใช้สอนได้"} &nbsp; [{w.status === "returned" ? " ✓ " : "   "}] ไม่อนุมัติ ให้ปรับปรุงแก้ไข</p>
          <div className="mb-1 border-b border-dotted border-black pt-6" />
          <p>({director || "................................................"})</p>
          <p>ผู้อำนวยการ{school}</p>
          <p>วันที่ {w.reviewed_at ? formatThaiDate(bkkDate(w.reviewed_at), "long") : "........................................"}</p>
        </div>
      </article>
    </div>
  );
}
