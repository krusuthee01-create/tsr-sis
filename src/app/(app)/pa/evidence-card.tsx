// หลักฐานจากระบบตามปีงบประมาณ (staff_evidence) — ครูใช้ประกอบรายงาน PA2 · กรรมการใช้ประกอบการให้คะแนน
// collapsed: หน้าของครูเอง พับไว้เป็นแถวสรุปบรรทัดเดียว เพื่อให้ฟอร์มส่งงานอยู่ใกล้ด้านบน
import { CaretDown } from "@phosphor-icons/react/dist/ssr";
import { supabaseServer } from "@/lib/supabase/server";
import { Card, SectionTitle } from "@/components/ui";
import { EvidencePanel } from "@/components/evidence-panel";
import { evidenceSummary, paFiscalRange, type StaffEvidence } from "@/lib/evidence";
import { formatThaiDate } from "@/lib/thai-date";

export async function PaEvidenceCard({ staffId, year, note, collapsed = false }: { staffId: string; year: number; note: string; collapsed?: boolean }) {
  const range = paFiscalRange(year);
  const sb = await supabaseServer();
  const { data } = await sb.rpc("staff_evidence", { p_staff: staffId, p_from: range.from, p_to: range.to });
  const evidence = (data as StaffEvidence | null) ?? null;
  const title = `หลักฐานจากระบบ ปีงบประมาณ ${year}`;
  const meta = <p className="text-sm text-muted">{formatThaiDate(range.from)} – {formatThaiDate(range.to)} · {note}</p>;

  if (!collapsed) {
    return (
      <Card>
        <SectionTitle>{title}</SectionTitle>
        <div className="-mt-1 mb-3">{meta}</div>
        <EvidencePanel data={evidence} />
      </Card>
    );
  }

  const summary = evidence ? evidenceSummary(evidence) : [];
  return (
    <Card>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span role="heading" aria-level={2} className="block text-lg font-semibold">{title}</span>
            <span className="block text-sm text-muted">
              {!evidence ? "ดึงหลักฐานจากระบบไม่สำเร็จ" : summary.length ? summary.join(" · ") : "ยังไม่มีข้อมูลในปีงบประมาณนี้"}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-navy-700">
            <span className="group-open:hidden">ดูทั้งหมด</span><span className="hidden group-open:inline">ย่อ</span>
            <CaretDown size={18} weight="bold" className="transition-transform group-open:rotate-180" aria-hidden />
          </span>
        </summary>
        <div className="mt-3 flex flex-col gap-3 border-t border-slate-100 pt-3">
          {meta}
          <EvidencePanel data={evidence} />
        </div>
      </details>
    </Card>
  );
}
