import { notFound } from "next/navigation";
import { getSettings } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { PrintButton } from "@/components/export-button";
import { loadClassroom } from "../load";
import { Slips } from "./slips";

export const metadata = { title: "สลิปรหัสดูผลการเรียน" };

/** สลิปให้ผู้ปกครอง 8 ใบต่อ A4 · เฉพาะฝ่ายวิชาการและครูประจำชั้นของห้อง */
export default async function SlipsPage({ params }: { params: Promise<{ classroom: string }> }) {
  const { classroom } = await params;
  const [d, settings] = await Promise.all([loadClassroom(classroom, {}), getSettings()]);
  if (!d.canEdit) notFound();
  const rows = d.roster.filter((r) => r.code && r.student_code).map((r) => ({
    name: r.name, number: r.number, student_code: r.student_code, code: r.code!,
  }));
  return (
    <div className="mx-auto max-w-4xl">
      <div className="no-print">
        <PageHeader title={`สลิปรหัสดูผลการเรียน ${d.name}`} module="report" back={`/report-cards/${d.id}`}
          subtitle={`${rows.length} ใบ · ตัดตามเส้นประ แจกผู้ปกครองทีละคน`} actions={<PrintButton />} />
        <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          สลิปแต่ละใบเปิดดูผลการเรียนของนักเรียนคนนั้นได้ทันที — ส่งถึงมือผู้ปกครองโดยตรง อย่าโพสต์หรือส่งในกลุ่มรวม
        </p>
      </div>
      {rows.length ? <Slips rows={rows} room={d.name} school={settings?.school_name ?? ""} />
        : <p className="py-8 text-center text-muted">ยังไม่มีนักเรียนที่มีรหัส — กลับไปกด “สร้างรหัส” ก่อน</p>}
    </div>
  );
}
