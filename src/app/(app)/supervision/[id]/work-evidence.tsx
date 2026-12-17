// งานของครูในภาคเรียนเดียวกับการนิเทศ (sup_work_evidence) — แผน บันทึกหลังสอน สื่อ ให้ผู้นิเทศเปิดดูประกอบได้
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { formatThaiDate } from "@/lib/thai-date";
import { WORK_KIND_LABEL, WORK_STATUS_LABEL, type WorkItem } from "@/lib/evidence";

type Data = { plan: { id: string; title: string; status: string } | null; items: WorkItem[] };

export async function SupWorkEvidence({ bookingId, term, year }: { bookingId: string; term: number; year: number }) {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("sup_work_evidence", { p_booking: bookingId });
  if (error || !data) return null;
  const d = data as Data;
  return (
    <section aria-label="งานของครูในภาคเรียนนี้" className="rounded-2xl bg-slate-50 p-3">
      <p className="mb-1.5 text-sm font-bold">งานของครูในภาคเรียน {term}/{year} ({d.items.length})</p>
      {d.items.length ? (
        <ul className="flex flex-col gap-1 text-sm">
          {d.items.map((w) => (
            <li key={w.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-xs text-muted">{w.date ? formatThaiDate(w.date) : "-"}</span>
              <span className="text-xs text-muted">{WORK_KIND_LABEL[w.kind] ?? w.kind}</span>
              <Link href={`/work/${w.id}`} className="font-semibold text-navy-700 underline-offset-2 hover:underline">{w.title}</Link>
              {d.plan?.id === w.id && <span className="rounded-full bg-teal-100 px-2 text-xs font-semibold text-teal-900">แผนที่ใช้นิเทศ</span>}
              <span className="text-xs text-muted">{WORK_STATUS_LABEL[w.status] ?? w.status}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">ยังไม่มีแผน บันทึกหลังสอน หรือสื่อที่ส่งในภาคเรียนนี้</p>}
    </section>
  );
}
