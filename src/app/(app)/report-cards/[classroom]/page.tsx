import { Printer } from "@phosphor-icons/react/dist/ssr";
import { PageHeader } from "@/components/page-header";
import { EmptyState, LinkButton, LinkTabs } from "@/components/ui";
import { termLabel } from "@/lib/report-card";
import { termState } from "../data";
import { loadClassroom } from "./load";
import { ClassView } from "./class-view";

export const metadata = { title: "ผลการเรียนรายห้อง" };

export default async function ClassReportPage({ params, searchParams }: {
  params: Promise<{ classroom: string }>; searchParams: Promise<{ y?: string; t?: string }>;
}) {
  const [{ classroom }, sp] = await Promise.all([params, searchParams]);
  const d = await loadClassroom(classroom, sp);
  const missing = d.roster.filter((r) => !r.code).length;
  const st = d.term ? termState(d.term) : null;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={`ผลการเรียน ${d.name}`} module="report" back="/report-cards" help="report-cards"
        subtitle={d.term ? `${termLabel(d.term.year, d.term.term)} · ${st?.label}` : `ปีการศึกษา ${d.room.year}`}
        actions={d.canEdit && d.roster.length > 0 && missing < d.roster.length
          ? <LinkButton href={`/report-cards/${d.id}/slips`} variant="secondary"><Printer size={20} weight="duotone" /> พิมพ์สลิปรหัส</LinkButton>
          : undefined} />
      {d.terms.length > 1 && (
        <div className="mb-3">
          <LinkTabs label="ภาคเรียน" current={d.term ? `${d.term.year}-${d.term.term}` : ""}
            tabs={d.terms.map((x) => ({ id: `${x.year}-${x.term}`, label: `ภาค ${x.term}/${x.year}`, href: `/report-cards/${d.id}?y=${x.year}&t=${x.term}` }))} />
        </div>
      )}
      {d.roster.length === 0 ? (
        <EmptyState title="ยังไม่มีนักเรียนในห้องนี้">เพิ่มนักเรียนเข้าห้องได้ที่ทะเบียนนักเรียน</EmptyState>
      ) : (
        <ClassView classroom={d.id} term={d.term ? { year: d.term.year, term: d.term.term } : null}
          roster={d.roster} canEdit={d.canEdit} missingCodes={missing} />
      )}
    </div>
  );
}
