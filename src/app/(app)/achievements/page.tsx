import Link from "next/link";
import { Buildings, MagnifyingGlass, Plus, Trophy } from "@phosphor-icons/react/dist/ssr";
import { getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Button, Card, EmptyState, LinkButton, LinkTabs } from "@/components/ui";
import { formatThaiDate, todayISO } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { CATEGORIES, LEVELS, STATUS, headline, weight, type AchPerson } from "@/lib/achievements";
import { canReview, peopleOf, type AchRow } from "./data";

export const metadata = { title: "ผลงาน / แฟ้มผลงาน" };

type SP = { t?: string; y?: string; cat?: string; lv?: string; who?: string; q?: string; sort?: string };

function academicYearToday(): number {
  const [y, m] = todayISO().split("-").map(Number);
  return y + 543 - (m < 5 ? 1 : 0);
}

/** "ด.ช.ก ข และอีก 2 คน" */
function peopleText(list: AchPerson[], role: string): string {
  const ps = list.filter((p) => p.role === role);
  if (!ps.length) return "";
  return ps.length === 1 ? ps[0].name : `${ps[0].name} และอีก ${ps.length - 1} คน`;
}

export default async function AchievementsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const [profile, settings, sb] = await Promise.all([getProfile(), getSettings(), supabaseServer()]);
  const reviewer = await canReview(sb);
  const tabIds = reviewer ? ["all", "mine", "queue"] : ["all", "mine"];
  const tab = tabIds.includes(sp.t ?? "") ? sp.t! : "all";

  const { data: ys } = await sb.from("achievements").select("year").limit(5000);
  const current = settings?.current_year ?? academicYearToday();
  const years = [...new Set([current, ...((ys ?? []) as { year: number }[]).map((r) => r.year)])].sort((a, b) => b - a);
  const year = years.includes(Number(sp.y)) ? Number(sp.y) : current;
  const cat = sp.cat && CATEGORIES[sp.cat] ? sp.cat : "";
  const lv = sp.lv && LEVELS[sp.lv] ? sp.lv : "";
  const who = ["student", "staff", "school"].includes(sp.who ?? "") ? sp.who! : "";
  const q = (sp.q ?? "").trim().slice(0, 100);
  const sort = sp.sort === "level" ? "level" : "date";

  let query = sb.from("achievements").select("id, category, level, result, result_note, title, event_name, organizer, award_date, year, term, for_school, status, created_by, review_note");
  if (tab === "queue") query = query.eq("status", "submitted");
  else query = query.eq("year", year);
  if (tab === "all") query = query.eq("status", "verified");
  const { data } = await query.order("award_date", { ascending: false }).order("created_at", { ascending: false }).limit(3000);
  const rows0 = (data ?? []) as AchRow[];
  const people = await peopleOf(sb, rows0.map((r) => r.id));
  const me = profile?.id ?? "";
  const qq = q.replace(/\s+/g, "").toLowerCase();
  let rows = rows0.filter((r) => {
    const ps = people.get(r.id) ?? [];
    if (tab === "mine" && r.created_by !== me && !ps.some((p) => p.staff_id === me)) return false;
    if (cat && r.category !== cat) return false;
    if (lv && r.level !== lv) return false;
    if (who === "school" && !r.for_school) return false;
    if ((who === "student" || who === "staff") && !ps.some((p) => p.kind === who && p.role === "awardee")) return false;
    if (qq && ![r.title, r.event_name, r.organizer, ...ps.map((p) => p.name)].some((v) => (v ?? "").replace(/\s+/g, "").toLowerCase().includes(qq))) return false;
    return true;
  });
  if (sort === "level") rows = [...rows].sort((a, b) => weight(b) - weight(a) || b.award_date.localeCompare(a.award_date));

  const { count: queueCount } = reviewer ? await sb.from("achievements").select("id", { count: "exact", head: true }).eq("status", "submitted") : { count: 0 };
  const myBack = tab === "mine" ? rows.filter((r) => r.status === "rejected" && r.created_by === me).length : 0;
  const keep = (extra: Record<string, string>) => `/achievements?${new URLSearchParams({ ...Object.fromEntries(Object.entries({ y: sp.y, cat: sp.cat, lv: sp.lv, who: sp.who, q: sp.q, sort: sp.sort }).filter(([, v]) => v)) as Record<string, string>, ...extra })}`;
  const labels: Record<string, string> = { all: "ผลงานโรงเรียน (ยืนยันแล้ว)", mine: "ของฉัน", queue: `รอตรวจสอบ (${queueCount ?? 0})` };
  const filtered = Boolean(cat || lv || who || q);
  const sel = "min-h-11 rounded-xl border border-line bg-white px-3 text-base font-normal";

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="ผลงาน / แฟ้มผลงาน" module="achievements" help="achievements"
        subtitle="รางวัล เกียรติบัตร และผลงานของนักเรียน ครู ผู้บริหาร และโรงเรียน — บันทึกครั้งเดียว แสดงในแฟ้มผลงานของทุกคนที่เกี่ยวข้อง"
        actions={
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`/achievements/portfolio/${me}`} variant="secondary">แฟ้มผลงานของฉัน</LinkButton>
            <LinkButton href="/achievements/portfolio/school" variant="secondary"><Buildings size={20} /> แฟ้มผลงานโรงเรียน</LinkButton>
            <LinkButton href="/honors" variant="secondary"><Trophy size={20} /> ทำเนียบเกียรติยศ</LinkButton>
            <LinkButton href="/achievements/new" variant="secondary"><Plus size={20} weight="bold" /> บันทึกผลงาน</LinkButton>
          </div>
        } />
      <LinkTabs tabs={[...tabIds.map((id) => ({ id, label: labels[id], href: keep({ t: id }) })), { id: "summary", label: "สรุป / รายงาน", href: "/achievements/summary" }]} current={tab} />

      <form action={withBase("/achievements")} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="t" value={tab} />
        {tab !== "queue" && (
          <label className="flex flex-col gap-1 text-sm font-semibold">ปีการศึกษา
            <select name="y" defaultValue={year} className={sel}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm font-semibold">ของ
          <select name="who" defaultValue={who} className={sel}>
            <option value="">ทุกกลุ่ม</option><option value="student">นักเรียน</option><option value="staff">ครู / บุคลากร</option><option value="school">โรงเรียน</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">ประเภท
          <select name="cat" defaultValue={cat} className={sel}>
            <option value="">ทุกประเภท</option>
            {Object.entries(CATEGORIES).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">ระดับ
          <select name="lv" defaultValue={lv} className={sel}>
            <option value="">ทุกระดับ</option>
            {Object.entries(LEVELS).map(([k, l]) => <option key={k} value={k}>{l.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">เรียง
          <select name="sort" defaultValue={sort} className={sel}><option value="date">วันที่ล่าสุด</option><option value="level">ระดับสูงสุด</option></select>
        </label>
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold">ค้นหา
          <input name="q" defaultValue={q} placeholder="ชื่อผลงาน รายการ ชื่อนักเรียนหรือครู" className={sel} />
        </label>
        <Button type="submit" variant="secondary"><MagnifyingGlass size={20} /> แสดง</Button>
      </form>

      {myBack > 0 && <p className="rounded-xl bg-red-50 p-3 font-medium text-red-900">มีผลงานถูกส่งคืนให้แก้ไข {myBack} รายการ — เปิดดูเหตุผลและแก้ไขแล้วบันทึกใหม่</p>}

      {rows.length === 0 ? (
        <EmptyState icon={<Trophy size={40} className="text-amber-600" />}
          title={tab === "queue" ? "ไม่มีผลงานรอตรวจสอบ" : filtered ? "ไม่พบผลงานที่ตรงกับการค้นหา" : `ยังไม่มีผลงานในปีการศึกษา ${year}`}>
          {tab === "queue" ? "ตรวจครบแล้ว" : filtered ? "ลองเปลี่ยนคำค้นหรือตัวกรอง" : tab === "all" ? "ผลงานจะแสดงที่นี่เมื่อผู้ตรวจสอบยืนยันแล้ว — กด “บันทึกผลงาน” เพื่อเริ่ม" : "กด “บันทึกผลงาน” เพื่อบันทึกผลงานของคุณหรือของนักเรียนที่ฝึกสอน"}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-muted">{rows.length} รายการ{tab !== "queue" ? ` · ปีการศึกษา ${year}` : " · ทุกปี"}</p>
          <div className="grid gap-3 md:grid-cols-2">
            {rows.map((r) => {
              const ps = people.get(r.id) ?? [];
              const st = STATUS[r.status] ?? STATUS.submitted;
              const award = peopleText(ps, "awardee");
              const coach = peopleText(ps, "coach");
              const h = headline(r);
              return (
                <Link key={r.id} href={`/achievements/${r.id}`} className="block">
                  <Card className="flex h-full flex-col gap-2 hover:shadow-md">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="amber">{CATEGORIES[r.category]?.short}</Badge>
                      {r.for_school && <Badge tone="blue"><Buildings size={14} className="mr-1 inline" />โรงเรียน</Badge>}
                      {tab !== "all" && <Badge tone={st.tone}>{st.label}</Badge>}
                    </div>
                    {h && <p className="font-bold text-amber-800">{h}</p>}
                    <p className="text-lg font-bold leading-snug">{r.title}</p>
                    <p className="text-sm text-muted">
                      {formatThaiDate(r.award_date)}{r.organizer ? ` · ${r.organizer}` : ""}
                      {award && <><br />ผู้ได้รับ: {award}</>}
                      {coach && <><br />ครูผู้ฝึกสอน: {coach}</>}
                    </p>
                    {r.status === "rejected" && r.review_note && <p className="text-sm text-red-800">ส่งคืน: {r.review_note}</p>}
                  </Card>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
