import Link from "next/link";
import { formatThaiDate } from "@/lib/thai-date";
import { fmtHours } from "@/lib/training";
import type { WorkStatus } from "@/lib/work";
import { fullName, type StaffName } from "../work/data";
import { StatusBadge } from "../work/status-badge";

export type TrainingRow = {
  id: string; status: WorkStatus; title: string; media_type: string | null; start_date: string; end_date: string | null; hours: number | string | null;
  learning_area: string | null; submitted_at: string | null; staff_id: string; details: { organizer?: string; location?: string; format?: string } | null;
  staff: (StaffName & { position: string | null }) | null;
};
export const SELECT = "id, status, title, media_type, start_date, end_date, hours, learning_area, submitted_at, staff_id, details, staff:staff!work_submissions_staff_id_fkey(prefix, first_name, last_name, position)";

export const dateRange = (s: string, e: string | null) => (e && e !== s ? `${formatThaiDate(s)} – ${formatThaiDate(e)}` : formatThaiDate(s));
export const num = (h: TrainingRow["hours"]) => Number(h ?? 0);

export function TrainingTable({ rows, showOwner }: { rows: TrainingRow[]; showOwner?: boolean }) {
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label="ตารางรายงาน (เลื่อนซ้าย-ขวาได้)">
      <table className="data-table">
        <thead><tr><th>วันที่</th>{showOwner && <th>ผู้รายงาน</th>}<th>หัวข้อ</th><th>ประเภท</th><th className="text-right">ชม.</th><th>สถานะ</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap">{dateRange(r.start_date, r.end_date)}</td>
              {showOwner && <td className="whitespace-nowrap">{fullName(r.staff)}</td>}
              <td className="min-w-[11rem]"><Link href={`/work/${r.id}`} className="font-semibold text-navy-700 hover:underline">{r.title}</Link>{r.details?.organizer && <div className="text-sm text-muted">{r.details.organizer}</div>}</td>
              <td className="whitespace-nowrap">{r.media_type ?? "-"}</td>
              <td className="text-right font-semibold">{fmtHours(r.hours)}</td>
              <td><StatusBadge status={r.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

