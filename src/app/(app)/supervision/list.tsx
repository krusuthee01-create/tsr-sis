// รายการนิเทศ (ใช้ได้ทั้ง server/client)
import Link from "next/link";
import { StaffAvatar } from "@/components/staff-avatar";
import { CaretRight } from "@phosphor-icons/react/dist/ssr";
import { Badge } from "@/components/ui";
import { formatThaiDate } from "@/lib/thai-date";
import { BOOKING_STATUS, RATING_TONE, docStatusOf, hhmm, isBookingStatus, nextStep } from "@/lib/supervision";
import { fullName } from "../work/data";
import type { BookingRow } from "./data";

export function BookingList({ rows, today, role, showTeacher = true, showSupervisor = true, empty }: {
  rows: BookingRow[]; today: string; role: "owner" | "supervisor" | "viewer"; showTeacher?: boolean; showSupervisor?: boolean; empty?: React.ReactNode;
}) {
  if (!rows.length) return <>{empty ?? <p className="py-6 text-center text-sm text-muted">ไม่มีรายการ</p>}</>;
  return (
    <ul className="flex flex-col divide-y divide-slate-100">
      {rows.map((b) => {
        const st = isBookingStatus(b.status) ? BOOKING_STATUS[b.status] : BOOKING_STATUS.pending;
        const doc = docStatusOf(b.doc_status);
        const ev = b.evaluation;
        const step = nextStep({ ...b, evaluation_status: ev?.status ?? null, acknowledged: Boolean(ev?.acknowledged_at) }, today, role);
        return (
          <li key={b.id}>
            <Link href={`/supervision/${b.id}`} className="flex items-center gap-3 py-3 hover:bg-slate-50 md:px-2">
              <div className="w-16 shrink-0 text-center">
                <p className="text-xs font-semibold text-muted">{formatThaiDate(b.obs_date).replace(/ \d+$/, "")}</p>
                <p className="text-sm font-bold">{b.period ? `คาบ ${b.period}` : hhmm(b.start_time)}</p>
              </div>
              {showTeacher && b.teacher && <StaffAvatar person={b.teacher} size="md" />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {showTeacher ? fullName(b.teacher) : b.subject_label}
                  <span className="font-normal text-slate-600"> · {showTeacher ? `${b.subject_label} ` : ""}{b.room_label}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {b.status === "confirmed" && <Badge tone={doc.tone}>{doc.label}</Badge>}
                  {ev?.status === "published" && ev.rating && <Badge tone={RATING_TONE[ev.rating] ?? "gray"}>{ev.rating} {ev.percent}%</Badge>}
                  {ev?.status === "draft" && role !== "owner" && <Badge tone="purple">ผลร่าง</Badge>}
                  {showSupervisor && b.supervisor && <span className="text-xs text-slate-600">ผู้นิเทศ {fullName(b.supervisor)}</span>}
                </div>
                {step && role !== "viewer" && <p className="mt-1 text-xs font-semibold text-amber-800">→ {step}</p>}
              </div>
              <CaretRight size={20} className="shrink-0 text-slate-400" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
