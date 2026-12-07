import { withBase } from "@/lib/base-path";
import { formatThaiDate } from "@/lib/thai-date";
import { driveFileId } from "@/lib/work";
import { fmtHours, type TrainingDetails } from "@/lib/training";
import { fullName, type StaffName } from "../../data";

type W = {
  title: string; media_type: string | null; learning_area: string | null; start_date: string | null; end_date: string | null; hours: number | null;
  details: TrainingDetails | null; status: string; review: Record<string, string> | null; reviewed_by_name: string | null; reviewed_at: string | null;
  staff: (StaffName & { position: string | null; academic_rank: string | null }) | null;
};
type F = { id: string; name: string; drive_file_id: string | null; external_url: string | null };

const bkkDate = (ts: string | null) => (ts ? new Date(new Date(ts).getTime() + 7 * 3600_000).toISOString().slice(0, 10) : null);

/** แบบรายงานผลการไปราชการ / การอบรม / การประชุม (รูปแบบเดียวกับระบบเดิม) พร้อมความเห็นผู้อำนวยการ และภาคผนวกภาพกิจกรรม 4 ภาพ */
export function TrainingReport({ w, files, school, directorName }: { w: W; files: F[]; school: string; directorName: string }) {
  const d = w.details ?? {};
  const staff = w.staff;
  const review = w.review ?? {};
  const approved = w.status === "approved";
  const date = w.end_date && w.end_date !== w.start_date
    ? `วันที่ ${formatThaiDate(w.start_date, "long")} ถึง ${formatThaiDate(w.end_date, "long")}`
    : `วันที่ ${formatThaiDate(w.start_date, "long")}`;
  const images = files
    .filter((f) => /\.(png|jpe?g)$/i.test(f.name) || (f.external_url && f.name.startsWith("ภาพกิจกรรม")))
    .map((f) => {
      const ext = f.external_url ? driveFileId(f.external_url) : null;
      return f.drive_file_id ? withBase(`/work/api/file/${f.id}`) : ext ? `https://drive.google.com/thumbnail?id=${ext}&sz=w800` : null;
    })
    .filter((x): x is string => Boolean(x))
    .slice(0, 4);
  const row = "grid grid-cols-[8.5rem_1fr] gap-2 py-0.5";

  return (
    <article className="bg-white p-[16mm] text-[15px] leading-relaxed text-black shadow print:p-0 print:shadow-none">
      <header className="mb-5 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={withBase("/icons/logo.png")} alt="" className="mx-auto mb-2 size-20" />
        <h1 className="text-xl font-bold">แบบรายงานผลการไปราชการ / การอบรม / การประชุม</h1>
        <p className="text-lg font-bold">{school}</p>
      </header>
      <div className="mb-4">
        <div className={row}><b>ชื่อผู้รายงาน</b><span>{fullName(staff)} &nbsp; <b>ตำแหน่ง</b> {[staff?.position, staff?.academic_rank].filter(Boolean).join(" ") || "ครู"}</span></div>
        <div className={row}><b>กลุ่มสาระฯ/ฝ่าย</b><span>{w.learning_area ?? "-"}</span></div>
        <div className={row}><b>อ้างถึงหนังสือ/คำสั่ง</b><span>{d.doc_no ?? "-"}</span></div>
        <div className={row}><b>หัวข้อกิจกรรม</b><span>{w.title}</span></div>
        <div className={row}><b>หน่วยงานที่จัด</b><span>{d.organizer ?? "-"}</span></div>
        <div className={row}><b>รูปแบบ</b><span>{[d.format, w.media_type && `(${w.media_type})`].filter(Boolean).join(" ") || "-"}</span></div>
        <div className={row}><b>สถานที่</b><span>{d.location ?? "-"}</span></div>
        <div className={row}><b>ระยะเวลา</b><span>{date} (รวม {fmtHours(w.hours)} ชั่วโมง)</span></div>
      </div>
      <h2 className="font-bold">๑. สิ่งที่ได้รับจากการเข้าร่วมกิจกรรม (สรุปสาระสำคัญ)</h2>
      <p className="mb-3 whitespace-pre-line pl-6 text-justify">{d.takeaways ?? "-"}</p>
      <h2 className="font-bold">๒. ประโยชน์ที่ได้รับ และการนำไปประยุกต์ใช้ในการปฏิบัติงาน</h2>
      <p className="mb-6 whitespace-pre-line pl-6 text-justify">{d.benefits ?? "-"}</p>

      <div className="grid grid-cols-2 gap-6 break-inside-avoid text-center">
        <div className="flex flex-col justify-end">
          <div className="mb-1 border-b border-dotted border-black pt-10" />
          <p>({fullName(staff)})</p>
          <p>ผู้รายงาน</p>
        </div>
        <div>
          <p className="text-left font-bold">ความเห็นผู้อำนวยการโรงเรียน</p>
          <p className="text-left">[{approved ? " ✓ " : "   "}] ทราบ/อนุมัติ &nbsp; [{w.status === "returned" ? " ✓ " : "   "}] ให้ปรับปรุงแก้ไข</p>
          <p className="min-h-12 whitespace-pre-line text-left">{review.suggestion || "........................................................................\n........................................................................"}</p>
          <div className="mb-1 border-b border-dotted border-black pt-6" />
          <p>({directorName || "................................................"})</p>
          <p>ผู้อำนวยการ{school}</p>
          <p>วันที่ {w.reviewed_at && w.status !== "pending" ? formatThaiDate(bkkDate(w.reviewed_at), "long") : "........................................"}</p>
        </div>
      </div>

      {images.length > 0 && (
        <section className="mt-8 break-before-page print:mt-0">
          <h2 className="text-center text-lg font-bold">ภาคผนวก (ภาพประกอบกิจกรรม)</h2>
          <p className="mb-4 text-center">เรื่อง: {w.title}</p>
          <div className="grid grid-cols-2 gap-3">
            {images.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={src} alt={`ภาพกิจกรรม ${i + 1}`} referrerPolicy="no-referrer" className="aspect-[4/3] w-full border border-black object-cover" />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
