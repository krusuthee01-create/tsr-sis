import Link from "next/link";
import { CalendarCheck, ChartBar, GearSix, Plus, Tray } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState, LinkButton, LinkTabs, SectionTitle, Stat } from "@/components/ui";
import { formatThaiDate, todayISO } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { termContext, type TermOpt } from "../work/data";
import { BOOKING_SELECT, canViewAllSup, isCoordinator, supervisionPool, type BookingRow, type PoolTeacher } from "./data";
import { BookingList } from "./list";

export const metadata = { title: "นิเทศภายใน" };

type SP = { t?: string; p?: string; s?: string };
const LABELS: Record<string, string> = { overview: "ภาพรวม", mine: "ของฉัน", assigned: "ต้องนิเทศ", manage: "จัดการ" };

export default async function SupervisionPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const [profile, sb, terms] = await Promise.all([getProfile(), supabaseServer(), termContext(sp.p)]);
  const me = profile?.id ?? "";
  const coord = isCoordinator(profile);
  const viewAll = canViewAllSup(profile);
  const today = todayISO();
  const { selected } = terms;

  // ผู้นิเทศ: อยู่ในรายชื่อของปีนี้ หรือมีรายการที่ได้รับมอบหมาย
  const [{ count: supYear }, { count: supAny }] = await Promise.all([
    sb.from("supervision_supervisors").select("staff_id", { count: "exact", head: true }).eq("staff_id", me).eq("year", selected.year),
    sb.from("supervision_bookings").select("id", { count: "exact", head: true }).eq("supervisor_id", me),
  ]);
  const isSupervisor = Boolean(supYear || supAny);
  const tabIds = ["overview", "mine", ...(isSupervisor ? ["assigned"] : []), ...(coord ? ["manage"] : [])];
  const tab = tabIds.includes(sp.t ?? "") ? sp.t! : coord ? "manage" : isSupervisor ? "assigned" : "mine";
  const href = (extra: Record<string, string>) => `/supervision?${new URLSearchParams({ ...(sp.p ? { p: sp.p } : {}), ...extra })}`;

  let q = sb.from("supervision_bookings").select(BOOKING_SELECT);
  if (tab === "mine") q = q.eq("staff_id", me);
  else if (tab === "assigned") q = q.eq("supervisor_id", me);
  if (tab !== "manage" || sp.s !== "queue") q = q.eq("year", selected.year).eq("term", selected.term);
  const { data } = await q.order("obs_date", { ascending: tab === "overview" }).order("start_time").limit(3000);
  const rows = (data ?? []) as unknown as BookingRow[];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="นิเทศภายใน" module="supervision" help="supervision"
        subtitle={coord ? "อนุมัติการจอง มอบหมายผู้นิเทศ ติดตามการส่งเอกสารและผลการนิเทศของครูทุกคน" : "จองวันนิเทศ ส่งแผนการสอน อัปโหลดภาพกิจกรรม และดูผลการนิเทศ"}
        actions={
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/supervision/new" variant="secondary"><Plus size={20} weight="bold" /> {coord ? "จองนิเทศ / บันทึก" : "จองนิเทศ"}</LinkButton>
            {viewAll && <LinkButton href="/supervision/report" variant="secondary"><ChartBar size={20} /> รายงานผลนิเทศ</LinkButton>}
            {coord && <LinkButton href="/supervision/settings" variant="secondary"><GearSix size={20} /> ตั้งค่า</LinkButton>}
          </div>
        } />
      <LinkTabs tabs={tabIds.map((id) => ({ id, label: LABELS[id], href: href({ t: id }) }))} current={tab} />
      {!(tab === "manage" && sp.s === "queue") && <TermSelect options={terms.options} selected={selected} tab={tab} s={sp.s} />}

      {tab === "overview" && <Overview rows={rows} today={today} viewAll={viewAll} coord={coord} sb={sb} term={selected} />}
      {tab === "mine" && (
        <Card>
          <BookingList rows={rows} today={today} role="owner" showTeacher={false}
            empty={<EmptyState icon={<CalendarCheck size={40} className="text-slate-400" />} title={`ยังไม่มีการนิเทศในภาคเรียนที่ ${selected.term}/${selected.year}`}
              action={<LinkButton href="/supervision/new"><Plus size={20} /> จองนิเทศ</LinkButton>}>เลือกวันและคาบที่สะดวก ฝ่ายวิชาการจะอนุมัติและมอบหมายผู้นิเทศ</EmptyState>} />
        </Card>
      )}
      {tab === "assigned" && <Assigned rows={rows} today={today} />}
      {tab === "manage" && <Manage rows={rows} today={today} s={sp.s} href={href} />}
    </div>
  );
}

function TermSelect({ options, selected, tab, s }: { options: TermOpt[]; selected: TermOpt; tab: string; s?: string }) {
  return (
    <form className="flex flex-wrap items-center gap-2" action={withBase("/supervision")}>
      <input type="hidden" name="t" value={tab} />
      {s && <input type="hidden" name="s" value={s} />}
      <label htmlFor="sup-term" className="text-sm font-semibold">ภาคเรียน</label>
      <select id="sup-term" name="p" defaultValue={selected.key} className="field-input w-auto">
        {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
      <button type="submit" className="min-h-[2.875rem] rounded-xl border-[1.5px] border-slate-300 bg-white px-4 font-semibold">แสดง</button>
    </form>
  );
}

function Assigned({ rows, today }: { rows: BookingRow[]; today: string }) {
  const active = rows.filter((b) => b.status === "confirmed");
  const docs = active.filter((b) => b.doc_status === "pending");
  const toEval = active.filter((b) => b.doc_status !== "pending" && b.obs_date <= today);
  const upcoming = active.filter((b) => b.doc_status !== "pending" && b.obs_date > today).reverse();
  const done = rows.filter((b) => b.status === "completed");
  const groups: [string, BookingRow[]][] = [["เอกสารรอตรวจ", docs], ["รอบันทึกผล / ประกาศผล", toEval], ["กำลังจะถึง", upcoming], ["นิเทศแล้ว", done]];
  if (!rows.length) return <Card><EmptyState icon={<Tray size={40} className="text-green-500" />} title="ยังไม่มีรายการที่ได้รับมอบหมายในภาคเรียนนี้" /></Card>;
  return (
    <>
      {groups.filter(([, r]) => r.length).map(([title, r]) => (
        <Card key={title}>
          <SectionTitle>{title} ({r.length})</SectionTitle>
          <BookingList rows={r} today={today} role="supervisor" showSupervisor={false} />
        </Card>
      ))}
    </>
  );
}

function Manage({ rows, today, s, href }: { rows: BookingRow[]; today: string; s?: string; href: (x: Record<string, string>) => string }) {
  const filters = [
    { id: "queue", label: "รออนุมัติ (ทุกภาค)" }, { id: "all", label: "ทั้งหมด" }, { id: "confirmed", label: "อนุมัติแล้ว" },
    { id: "docs", label: "เอกสารรอตรวจ" }, { id: "eval", label: "รอผลประเมิน" }, { id: "ack", label: "รอครูรับทราบ" }, { id: "completed", label: "นิเทศแล้ว" }, { id: "cancelled", label: "ยกเลิก" },
  ];
  const cur = filters.some((f) => f.id === s) ? s! : "queue";
  const pick: Record<string, (b: BookingRow) => boolean> = {
    queue: (b) => b.status === "pending" || b.status === "returned",
    all: (b) => b.status !== "cancelled",
    confirmed: (b) => b.status === "confirmed",
    docs: (b) => b.status === "confirmed" && b.doc_status === "pending",
    eval: (b) => b.status === "confirmed" && b.obs_date <= today,
    ack: (b) => b.evaluation?.status === "published" && !b.evaluation.acknowledged_at,
    completed: (b) => b.status === "completed",
    cancelled: (b) => b.status === "cancelled",
  };
  const list = rows.filter(pick[cur]);
  if (cur === "queue") list.sort((a, b) => a.obs_date.localeCompare(b.obs_date));
  return (
    <>
      <LinkTabs variant="filter" label="สถานะ" tabs={filters.map((f) => ({ id: f.id, label: f.label, href: href({ t: "manage", s: f.id }) }))} current={cur} />
      <Card>
        <BookingList rows={list} today={today} role="viewer"
          empty={cur === "queue" ? <EmptyState icon={<Tray size={40} className="text-green-500" />} title="ไม่มีการจองรออนุมัติ">เมื่อครูจองนิเทศ ระบบแจ้งเตือนบนมือถือ</EmptyState> : undefined} />
      </Card>
    </>
  );
}

async function Overview({ rows, today, viewAll, coord, sb, term }: { rows: BookingRow[]; today: string; viewAll: boolean; coord: boolean; sb: Awaited<ReturnType<typeof supabaseServer>>; term: TermOpt }) {
  const live = rows.filter((b) => b.status !== "cancelled");
  const upcoming = live.filter((b) => b.obs_date >= today && (b.status === "confirmed" || b.status === "pending")).slice(0, 30);
  const done = live.filter((b) => b.status === "completed");
  // คะแนนเฉลี่ยรวมนับทุกผลที่ประกาศ · รายด้านนับเฉพาะแบบประเมินปัจจุบัน (ผลรูปแบบเดิมชุดคำถามต่างกัน)
  const published = done.filter((b) => b.evaluation?.status === "published" && b.evaluation.percent !== null);
  const current = published.filter((b) => !b.evaluation!.legacy_format);
  const avg = published.length ? Math.round((published.reduce((s, b) => s + Number(b.evaluation!.percent), 0) / published.length) * 100) / 100 : null;

  // ครูที่ควรได้รับการนิเทศ (ดู supervisionPool)
  let notYet: NotYet[] = [];
  let totalTeachers = 0;
  let pool: PoolTeacher[] = [];
  if (viewAll) {
    pool = await supervisionPool(sb, term.year, term.term);
    totalTeachers = pool.length;
    const booked = new Set(live.map((b) => b.staff_id));
    notYet = pool.filter((t) => !t.ids.some((id) => booked.has(id)));
  }
  const doneIds = new Set(done.map((b) => b.staff_id));
  // นับตามรายชื่อครูที่ควรได้รับการนิเทศ (ไม่มีรายชื่อ → นับจากรายการที่นิเทศแล้ว)
  const supervised = pool.length ? pool.filter((t) => t.ids.some((id) => doneIds.has(id))).length : doneIds.size;
  const pending = live.filter((b) => b.status === "pending" || b.status === "returned").length;

  // ค่าเฉลี่ยรายด้าน (เฉพาะผลที่ประกาศ แบบใหม่) — ดึงคะแนนรายด้าน
  let sections: { topic: string; percent: number; n: number }[] = [];
  if (viewAll && current.length) {
    const { data: ev } = await sb.from("supervision_evaluations").select("sections").in("booking_id", current.map((b) => b.id));
    const acc = new Map<string, { s: number; m: number; n: number }>();
    for (const e of (ev ?? []) as { sections: { topic: string; score: number; max: number }[] }[]) {
      for (const s of e.sections ?? []) {
        const a = acc.get(s.topic) ?? { s: 0, m: 0, n: 0 };
        a.s += Number(s.score) || 0; a.m += Number(s.max) || 0; a.n++;
        acc.set(s.topic, a);
      }
    }
    sections = [...acc].map(([topic, a]) => ({ topic, percent: a.m ? Math.round((a.s * 10000) / a.m) / 100 : 0, n: a.n }));
  }

  return (
    <>
      {viewAll && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="ครูที่นิเทศแล้ว" value={`${supervised}${totalTeachers ? `/${totalTeachers}` : ""}`} tone="green"
            sub={totalTeachers ? <Progress value={(supervised * 100) / totalTeachers} /> : undefined} />
          <Stat label="รออนุมัติ" value={pending} tone={pending ? "amber" : "gray"} sub={pending ? "รอฝ่ายวิชาการ" : "ไม่มีค้าง"} />
          <Stat label="กำลังจะถึง" value={live.filter((b) => b.status === "confirmed" && b.obs_date >= today).length} tone="blue" sub="อนุมัติแล้ว" />
          <Stat label="ค่าเฉลี่ยผลการนิเทศ" value={avg !== null ? `${avg}%` : <span className="text-lg">ยังไม่มีผล</span>} sub={`จากผลที่ประกาศ ${published.length} รายการ`} />
        </div>
      )}
      <Card>
        <SectionTitle>ตารางนิเทศที่กำลังจะถึง</SectionTitle>
        <BookingList rows={upcoming} today={today} role="viewer"
          empty={<p className="py-6 text-center text-sm text-muted">ไม่มีการนิเทศที่กำลังจะถึงในภาคเรียนนี้</p>} />
      </Card>
      {viewAll && sections.length > 0 && (
        <Card>
          <SectionTitle>ผลการนิเทศรายด้าน (เฉลี่ย)</SectionTitle>
          <ul className="flex flex-col gap-2">
            {sections.map((s) => (
              <li key={s.topic} className="flex flex-col gap-1">
                <div className="flex justify-between gap-2 text-sm"><span>{s.topic}</span><span className="font-bold">{s.percent}%</span></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-orange-700" style={{ width: `${Math.min(100, s.percent)}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {viewAll && notYet.length > 0 && <NotYetCard list={notYet} coord={coord} />}
      {viewAll && done.length > 0 && (
        <Card>
          <SectionTitle>นิเทศแล้วล่าสุด</SectionTitle>
          <BookingList rows={[...done].sort((a, b) => b.obs_date.localeCompare(a.obs_date)).slice(0, 10)} today={today} role="viewer" />
          <p className="mt-2 text-xs text-muted">ข้อมูลภาคเรียนที่ {term.term}/{term.year} ณ {formatThaiDate(today)}</p>
        </Card>
      )}
    </>
  );
}

type NotYet = PoolTeacher;

function Progress({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <span className="mt-1 flex items-center gap-2">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-green-200" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label="ร้อยละครูที่นิเทศแล้ว">
        <span className="block h-full rounded-full bg-green-700" style={{ width: `${v}%` }} />
      </span>
      <span className="tabular-nums">{v}%</span>
    </span>
  );
}

/** รายชื่อครูที่ยังไม่จอง — เรียงตามชื่อ จัดเป็นคอลัมน์ตรงกัน กลุ่มสาระเป็นตัวเล็กท้ายแถว */
function NotYetCard({ list, coord }: { list: NotYet[]; coord: boolean }) {
  return (
    <Card>
      <SectionTitle action={coord ? <span className="hidden text-xs text-muted sm:inline">แตะชื่อเพื่อบันทึกการจองแทนครู</span> : undefined}>
        ครูที่ยังไม่ได้จองนิเทศในภาคเรียนนี้ ({list.length} คน)
      </SectionTitle>
      <ol className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((t, i) => {
          const body = (
            <>
              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-slate-400">{i + 1}.</span>
              <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
              {t.area && <span className="max-w-[45%] shrink-0 truncate text-xs text-muted">{t.area}</span>}
              {coord && <Plus size={16} className="shrink-0 text-slate-400 group-hover:text-navy-700" aria-hidden />}
            </>
          );
          return (
            <li key={t.id} className="border-b border-slate-100">
              {coord
                ? <Link href={`/supervision/new?staff=${t.id}`} className="group flex min-h-11 items-center gap-2 rounded-lg px-1 text-[0.9375rem] hover:bg-slate-50" title={`จองนิเทศให้ ${t.name}`}>{body}</Link>
                : <span className="flex min-h-11 items-center gap-2 px-1 text-[0.9375rem]">{body}</span>}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
