import Link from "next/link";
import { CaretRight, FileArrowUp, ArrowSquareOut } from "@phosphor-icons/react/dist/ssr";
import { can, getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState, LinkButton, LinkTabs, SectionTitle } from "@/components/ui";
import { classroomName, gradeSort } from "@/lib/domain";
import { termLabel } from "@/lib/report-card";
import { canManageReports, PUBLIC_URL_PATH, TERM_COLS, termState, type TermRow } from "./data";
import { TermPanel } from "./term-panel";

export const metadata = { title: "แจ้งผลการเรียนออนไลน์" };

type Room = { id: number; grade: string; room: number };

export default async function ReportCardsPage({ searchParams }: { searchParams: Promise<{ y?: string; t?: string }> }) {
  const sp = await searchParams;
  const sb = await supabaseServer();
  const [profile, settings, manager] = await Promise.all([getProfile(), getSettings(), canManageReports(sb)]);
  const leader = manager || can(profile, "executive");
  const homerooms = (profile?.homerooms ?? []).map((h) => h.classroom_id);

  const { data: termData } = await sb.from("report_terms").select(TERM_COLS).order("year", { ascending: false }).order("term", { ascending: false });
  const terms = (termData ?? []) as TermRow[];
  const y = Number(sp.y), t = Number(sp.t);
  const current = terms.find((x) => x.year === y && x.term === t) ?? terms[0] ?? null;
  const year = current?.year ?? settings?.current_year ?? 0;

  if (!leader && !homerooms.length) {
    return (
      <div className="mx-auto max-w-4xl">
        <PageHeader title="แจ้งผลการเรียนออนไลน์" module="report" help="report-cards" />
        <EmptyState title="หน้านี้สำหรับครูประจำชั้นและฝ่ายวิชาการ">ผู้ปกครองดูผลการเรียนได้ที่หน้า “ผลการเรียนออนไลน์” ด้วยรหัสจากสลิป</EmptyState>
      </div>
    );
  }

  const roomQuery = sb.from("classrooms").select("id, grade, room").eq("year", year);
  const [{ data: roomData }, { data: cards }, { data: views }, { data: codes }, { data: enrolled }] = await Promise.all([
    leader ? roomQuery : roomQuery.in("id", homerooms.length ? homerooms : [0]),
    current ? sb.from("report_cards").select("classroom_id, student_id, flags:data->flags").eq("year", current.year).eq("term", current.term).limit(3000) : Promise.resolve({ data: [] }),
    current ? sb.from("report_views").select("student_id").eq("year", current.year).eq("term", current.term).limit(3000) : Promise.resolve({ data: [] }),
    sb.from("report_access_codes").select("student_id").limit(5000),
    sb.from("enrollments").select("classroom_id, student_id, students!inner(status)").eq("year", year).eq("students.status", "studying").limit(5000),
  ]);
  const rooms = ((roomData ?? []) as Room[]).sort((a, b) => gradeSort(a.grade) - gradeSort(b.grade) || a.room - b.room);
  const viewed = new Set(((views ?? []) as { student_id: string }[]).map((v) => v.student_id));
  const hasCode = new Set(((codes ?? []) as { student_id: string }[]).map((c) => c.student_id));
  const stat = new Map<number, { students: number; cards: number; flagged: number; viewed: number; codes: number }>();
  const get = (id: number) => stat.get(id) ?? (stat.set(id, { students: 0, cards: 0, flagged: 0, viewed: 0, codes: 0 }), stat.get(id)!);
  for (const e of (enrolled ?? []) as { classroom_id: number; student_id: string }[]) {
    const s = get(e.classroom_id); s.students++; if (hasCode.has(e.student_id)) s.codes++;
  }
  for (const c of (cards ?? []) as { classroom_id: number; student_id: string; flags: unknown[] | null }[]) {
    const s = get(c.classroom_id); s.cards++;
    if (c.flags?.length) s.flagged++;
    if (viewed.has(c.student_id)) s.viewed++;
  }
  const total = [...stat.values()].reduce((a, s) => ({ cards: a.cards + s.cards, viewed: a.viewed + s.viewed }), { cards: 0, viewed: 0 });
  const st = current ? termState(current) : null;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="แจ้งผลการเรียนออนไลน์" subtitle="ผู้ปกครองดูผลด้วยเลขประจำตัว + รหัส 6 หลักจากสลิป" module="report" help="report-cards"
        actions={<>
          <LinkButton href={PUBLIC_URL_PATH} variant="secondary" target="_blank"><ArrowSquareOut size={20} /> หน้าผู้ปกครอง</LinkButton>
          {manager && <LinkButton href="/report-cards/import" variant="secondary"><FileArrowUp size={20} weight="duotone" /> นำเข้าผลการเรียน</LinkButton>}
        </>} />

      {terms.length > 1 && (
        <div className="mb-3">
          <LinkTabs label="ภาคเรียน" current={current ? `${current.year}-${current.term}` : ""}
            tabs={terms.map((x) => ({ id: `${x.year}-${x.term}`, label: `${x.term}/${x.year}`, href: `/report-cards?y=${x.year}&t=${x.term}` }))} />
        </div>
      )}

      {!current ? (
        <EmptyState title="ยังไม่มีผลการเรียนในระบบ" action={manager ? <LinkButton href="/report-cards/import"><FileArrowUp size={20} /> นำเข้าผลการเรียน</LinkButton> : undefined}>
          {manager ? "นำเข้าไฟล์ส่งออกจากระบบแจ้งผลการเรียนเดิม แล้วจึงประกาศผล" : "รอฝ่ายวิชาการนำเข้าผลการเรียน"}
        </EmptyState>
      ) : (
        <>
          <Card className="mb-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-semibold">{termLabel(current.year, current.term)}</h2>
                <p className="text-sm text-muted">นำเข้าแล้ว {total.cards} คน · ผู้ปกครองเปิดดูแล้ว {total.viewed} คน</p>
              </div>
              {st && <Badge tone={st.tone} className="!text-sm">{st.label}</Badge>}
            </div>
            {manager && <TermPanel term={current} />}
          </Card>

          <SectionTitle>รายห้อง</SectionTitle>
          {rooms.length ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {rooms.map((r) => {
                const s = stat.get(r.id) ?? { students: 0, cards: 0, flagged: 0, viewed: 0, codes: 0 };
                return (
                  <Link key={r.id} href={`/report-cards/${r.id}?y=${current.year}&t=${current.term}`}
                    className="flex items-center gap-3 rounded-[var(--radius-card)] bg-white px-4 py-3 shadow-[0_2px_12px_rgba(60,20,40,0.07)] hover:bg-slate-50">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{classroomName(r)}</span>
                      <span className="block text-sm text-muted">
                        ผล {s.cards}/{s.students} คน · รหัส {s.codes}/{s.students} · เปิดดู {s.viewed}
                      </span>
                    </span>
                    {s.flagged > 0 && <Badge tone="amber">ติดตาม {s.flagged}</Badge>}
                    <CaretRight size={20} className="text-slate-400" />
                  </Link>
                );
              })}
            </div>
          ) : (
            <EmptyState title="ไม่พบห้องเรียนของปีการศึกษานี้" />
          )}
        </>
      )}
    </div>
  );
}
