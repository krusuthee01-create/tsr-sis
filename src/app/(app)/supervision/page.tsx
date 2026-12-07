import Link from "next/link";
import { CalendarCheck, GearSix, Plus, Tray } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState, LinkButton, LinkTabs, SectionTitle, Stat } from "@/components/ui";
import { formatThaiDate, todayISO } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { fullName, termContext, type StaffName, type TermOpt } from "../work/data";
import { BOOKING_SELECT, canViewAllSup, isCoordinator, type BookingRow } from "./data";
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
    <form className="flex flex-wrap items-end gap-2" action={withBase("/supervision")}>
      <input type="hidden" name="t" value={tab} />
      {s && <input type="hidden" name="s" value={s} />}
      <label className="flex flex-col gap-1 text-sm font-semibold">ภาคเรียน
        <select name="p" defaultValue={selected.key} className="field-input">
          {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>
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
  const published = done.filter((b) => b.evaluation?.status === "published" && b.evaluation.percent !== null && !b.evaluation.legacy_format);
  const avg = published.length ? Math.round((published.reduce((s, b) => s + Number(b.evaluation!.percent), 0) / published.length) * 100) / 100 : null;

  // ครูที่ควรได้รับการนิเทศ: ครูผู้สอนของภาคเรียนนี้ (ไม่มีข้อมูลครูผู้สอน → บุคลากรที่ใช้งานทั้งหมด ยกเว้น ผอ.)
  let notYet: { id: string; name: string }[] = [];
  let totalTeachers = 0;
  if (viewAll) {
    const { data: t } = await sb.from("terms").select("id").eq("year", term.year).eq("term", term.term).maybeSingle();
    const { data: asg } = t ? await sb.from("teaching_assignments").select("staff_id").eq("term_id", t.id) : { data: [] };
    const ids = new Set(((asg ?? []) as { staff_id: string }[]).map((a) => a.staff_id));
    const { data: staff } = await sb.from("staff").select("id, prefix, first_name, last_name, saraban_role").eq("active", true).eq("approved", true).order("first_name");
    const pool = ((staff ?? []) as (StaffName & { id: string; saraban_role: string })[]).filter((s) => (ids.size ? ids.has(s.id) : s.saraban_role !== "director"));
    totalTeachers = pool.length;
    const booked = new Set(live.map((b) => b.staff_id));
    notYet = pool.filter((s) => !booked.has(s.id)).map((s) => ({ id: s.id, name: fullName(s) }));
  }
  const supervised = new Set(done.map((b) => b.staff_id)).size;

  // ค่าเฉลี่ยรายด้าน (เฉพาะผลที่ประกาศ แบบใหม่) — ดึงคะแนนรายด้าน
  let sections: { topic: string; percent: number; n: number }[] = [];
  if (viewAll && published.length) {
    const { data: ev } = await sb.from("supervision_evaluations").select("sections").in("booking_id", published.map((b) => b.id));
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
          <Stat label="ครูที่นิเทศแล้ว" value={`${supervised}${totalTeachers ? `/${totalTeachers}` : ""}`} sub={totalTeachers ? `${Math.round((supervised * 100) / totalTeachers)}%` : undefined} tone="green" />
          <Stat label="รออนุมัติ" value={live.filter((b) => b.status === "pending").length} tone="amber" />
          <Stat label="กำลังจะถึง" value={live.filter((b) => b.status === "confirmed" && b.obs_date >= today).length} tone="blue" />
          <Stat label="ค่าเฉลี่ยผลการนิเทศ" value={avg !== null ? `${avg}%` : "-"} sub={`${published.length} รายการ`} />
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
      {viewAll && notYet.length > 0 && (
        <Card>
          <SectionTitle>ครูที่ยังไม่ได้จองนิเทศในภาคเรียนนี้ ({notYet.length})</SectionTitle>
          <ul className="flex flex-wrap gap-2 text-sm">
            {notYet.map((t) => (
              <li key={t.id}>{coord ? <Link href={`/supervision/new?staff=${t.id}`} className="inline-flex rounded-full bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-200">{t.name}</Link> : <span className="inline-flex rounded-full bg-slate-100 px-3 py-1.5 font-semibold text-slate-700">{t.name}</span>}</li>
            ))}
          </ul>
        </Card>
      )}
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
