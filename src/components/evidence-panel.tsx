// หลักฐานจากระบบ (staff_evidence): การ์ดสรุปตามด้าน PA2 + รายการงานที่เปิดดูต้นทางได้
// ใช้ร่วมกันใน PA และประเมินครูอัตราจ้าง — แสดงประกอบเท่านั้น ไม่ให้คะแนนแทนกรรมการ
import Link from "next/link";
import {
  Certificate, ChalkboardTeacher, FileText, MonitorPlay, Notebook, NotePencil, Trophy, UsersFour,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import { formatThaiDate } from "@/lib/thai-date";
import {
  paDomainGroups, WORK_KIND_LABEL, WORK_STATUS_LABEL, type EvidenceIcon, type StaffEvidence,
} from "@/lib/evidence";

const ICONS: Record<EvidenceIcon, Icon> = {
  plan: FileText, post: NotePencil, media: MonitorPlay, supervision: ChalkboardTeacher,
  worklog: Notebook, training: Certificate, plc: UsersFour, trophy: Trophy,
};

const date = (d: string | null) => (d ? formatThaiDate(d) : "-");
/** แถวรายการที่กดได้ทั้งแถว สูงอย่างน้อย 44px */
const ROW = "-mx-2 flex min-h-11 flex-col justify-center rounded-xl px-2 py-1.5 hover:bg-slate-50";

export function EvidencePanel({ data, grouped = true }: { data: StaffEvidence | null; grouped?: boolean }) {
  if (!data) return <p className="text-sm text-muted">ดึงหลักฐานจากระบบไม่สำเร็จ</p>;
  const groups = paDomainGroups(data);
  const cards = (list: ReturnType<typeof paDomainGroups>[number]["cards"]) => (
    <ul className="grid grid-cols-2 gap-2 md:grid-cols-3">
      {list.map((c) => {
        const I = ICONS[c.icon];
        return (
          <li key={c.key}>
            <Link href={c.href} className="flex h-full min-h-20 flex-col gap-1 rounded-2xl border-[1.5px] border-slate-200 bg-white p-3 hover:border-teal-400 sm:flex-row sm:items-start sm:gap-2">
              <I size={24} className="shrink-0 text-teal-700 sm:mt-0.5" aria-hidden />
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-muted">{c.label}</span>
                <span className="block font-display text-lg font-bold">{c.value}</span>
                <span className="block text-xs text-muted">{c.sub}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
  const items = data.items ?? [];
  const sup = data.supervision ?? [];
  const plc = data.plc_items ?? [];
  const ach = data.achievement_items ?? [];
  const total = items.length + sup.length + plc.length + ach.length;

  return (
    <div className="flex flex-col gap-3">
      {grouped
        ? groups.map((g) => (
            <section key={g.id} aria-label={g.title}>
              <h3 className="mb-1.5 text-sm font-bold text-slate-700">{g.title}</h3>
              {cards(g.cards)}
            </section>
          ))
        : cards(groups.flatMap((g) => g.cards))}
      {total > 0 && (
        <details className="rounded-2xl border-[1.5px] border-slate-200 bg-white">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-semibold">ดูรายการทั้งหมด ({total})</summary>
          <div className="flex flex-col gap-3 border-t border-slate-100 p-3 text-sm">
            {items.length > 0 && (
              <ItemList title="งานที่ส่งในระบบ">
                {items.map((w) => (
                  <li key={w.id}>
                    <Link href={`/work/${w.id}`} className={ROW}>
                      <span className="font-semibold text-navy-700">{w.title}</span>
                      <span className="text-xs text-muted">{date(w.date)} · {WORK_KIND_LABEL[w.kind] ?? w.kind} · {WORK_STATUS_LABEL[w.status] ?? w.status}</span>
                    </Link>
                  </li>
                ))}
              </ItemList>
            )}
            {sup.length > 0 && (
              <ItemList title="ผลการนิเทศที่ประกาศแล้ว">
                {sup.map((s) => (
                  <li key={s.id}>
                    <Link href={`/supervision/${s.id}`} className={ROW}>
                      <span className="font-semibold text-navy-700">{s.percent != null ? `${Number(s.percent)}%` : "ดูผล"}{s.rating ? ` · ${s.rating}` : ""}</span>
                      <span className="text-xs text-muted">{date(s.date)}</span>
                    </Link>
                  </li>
                ))}
              </ItemList>
            )}
            {plc.length > 0 && (
              <ItemList title="PLC">
                {plc.map((p, i) => <li key={i}><span className="text-xs text-muted">{date(p.date)}</span> {p.title}{p.hours ? ` · ${Number(p.hours)} ชม.` : ""}</li>)}
              </ItemList>
            )}
            {ach.length > 0 && (
              <ItemList title="ผลงาน / รางวัล">
                {ach.map((a, i) => <li key={i}><span className="text-xs text-muted">{date(a.date)}</span> {a.title}</li>)}
              </ItemList>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

function ItemList({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 font-bold">{title}</p>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </div>
  );
}
