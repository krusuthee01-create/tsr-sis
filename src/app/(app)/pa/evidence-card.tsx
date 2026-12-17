// หลักฐานจากระบบตามปีงบประมาณ (staff_evidence) — ครูใช้ประกอบรายงาน PA2 · กรรมการใช้ประกอบการให้คะแนน
import { supabaseServer } from "@/lib/supabase/server";
import { Card, SectionTitle } from "@/components/ui";
import { EvidencePanel } from "@/components/evidence-panel";
import { paFiscalRange, type StaffEvidence } from "@/lib/evidence";
import { formatThaiDate } from "@/lib/thai-date";

export async function PaEvidenceCard({ staffId, year, note }: { staffId: string; year: number; note: string }) {
  const range = paFiscalRange(year);
  const sb = await supabaseServer();
  const { data } = await sb.rpc("staff_evidence", { p_staff: staffId, p_from: range.from, p_to: range.to });
  return (
    <Card>
      <SectionTitle>หลักฐานจากระบบ ปีงบประมาณ {year}</SectionTitle>
      <p className="-mt-1 mb-3 text-sm text-muted">{formatThaiDate(range.from)} – {formatThaiDate(range.to)} · {note}</p>
      <EvidencePanel data={(data as StaffEvidence | null) ?? null} />
    </Card>
  );
}
