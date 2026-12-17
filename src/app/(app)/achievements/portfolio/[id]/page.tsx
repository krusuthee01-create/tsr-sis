import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Buildings, Plus } from "@phosphor-icons/react/dist/ssr";
import { getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { PrintButton } from "@/components/export-button";
import { Card, LinkButton, Stat } from "@/components/ui";
import { fullName } from "@/lib/domain";
import { StaffAvatar, type AvatarPerson } from "@/components/staff-avatar";
import { formatThaiDate } from "@/lib/thai-date";
import { CATEGORIES, LEVELS, PERSON_ROLES, STATUS, headline, weight } from "@/lib/achievements";
import { canReview, peopleOf, type AchRow } from "../../data";

export const metadata = { title: "แฟ้มผลงาน" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Work = { id: string; kind: string; title: string; year: number; term: number; start_date: string | null; hours: number | null; details: Record<string, string> | null; media_type: string | null };
type Plc = { id: string; title: string; act_date: string; hours: number | null; group_name: string; status: string };

/**
 * แฟ้มผลงานรายบุคคล (ครู/ผู้บริหาร) หรือของโรงเรียน (/achievements/portfolio/school)
 * รวมผลงานจากระบบผลงาน + อบรม วิจัย สื่อ PLC ที่บันทึกไว้ในระบบอื่นแล้ว — ข้อมูลแต่ละส่วนแสดงตามสิทธิ์ของผู้ดู
 */
export default async function PortfolioPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ y?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const school = id === "school";
  if (!school && !UUID.test(id)) notFound();
  const [profile, settings, sb] = await Promise.all([getProfile(), getSettings(), supabaseServer()]);
  if (!profile) redirect("/login");
  const reviewer = await canReview(sb);

  let title = settings?.school_name ?? "โรงเรียน";
  let sub = "ผลงานของโรงเรียน (ยืนยันแล้ว)";
  let person: AvatarPerson | null = null;
  if (!school) {
    const { data: st } = await sb.from("staff").select("id, prefix, first_name, last_name, position, academic_rank, photo_file_id").eq("id", id).maybeSingle();
    if (!st) notFound();
    title = fullName(st);
    person = st;
    sub = [st.position, st.academic_rank].filter(Boolean).join(" · ") || "ครูและบุคลากร";
  }
  const self = !school && id === profile.id;
  // ข้อมูลอบรม/วิจัย/สื่อ/PLC: เจ้าของแฟ้ม ผู้ตรวจสอบผลงาน และผู้ที่ดูงานทุกคนได้อยู่แล้ว (ผู้บริหาร/หัวหน้า)
  const canSeeOther = self || reviewer || (!school && (await sb.rpc("can_view_all_work")).data === true);

  // ผลงาน: ของโรงเรียน = for_school · ของบุคคล = ถูกผูกในรายชื่อ
  let achIds: string[] = [];
  if (school) {
    const { data } = await sb.from("achievements").select("id").eq("for_school", true).eq("status", "verified").limit(3000);
    achIds = (data ?? []).map((r) => r.id as string);
  } else {
    const { data } = await sb.from("achievement_people").select("achievement_id").eq("staff_id", id).limit(3000);
    achIds = [...new Set((data ?? []).map((r) => r.achievement_id as string))];
  }
  const rows: AchRow[] = [];
  for (let i = 0; i < achIds.length; i += 200) {
    const { data } = await sb.from("achievements").select("id, category, level, result, result_note, title, event_name, organizer, award_date, year, term, for_school, status")
      .in("id", achIds.slice(i, i + 200));
    rows.push(...((data ?? []) as AchRow[]));
  }
  // คนอื่นเห็นเฉพาะที่ยืนยันแล้ว · เจ้าของ/ผู้ตรวจเห็นที่รอตรวจด้วย
  const visible = rows.filter((r) => r.status === "verified" || self || reviewer);
  const years = [...new Set(visible.map((r) => r.year))].sort((a, b) => b - a);
  const year = years.includes(Number(sp.y)) ? Number(sp.y) : null;
  const ach = visible.filter((r) => !year || r.year === year).sort((a, b) => b.award_date.localeCompare(a.award_date));
  const people = await peopleOf(sb, ach.map((r) => r.id));
  const roleOf = (aid: string) => (people.get(aid) ?? []).find((p) => p.staff_id === id)?.role ?? "awardee";
  const own = ach.filter((r) => school || roleOf(r.id) === "awardee");
  const coached = school ? [] : ach.filter((r) => roleOf(r.id) !== "awardee");

  // งานจากระบบอื่น (เฉพาะบุคคล · RLS กรองตามสิทธิ์ผู้ดู)
  let works: Work[] = [];
  let plcs: Plc[] = [];
  if (!school && canSeeOther) {
    let wq = sb.from("work_submissions").select("id, kind, title, year, term, start_date, hours, details, media_type")
      .eq("staff_id", id).eq("status", "approved").in("kind", ["training", "research", "teaching_media"]);
    if (year) wq = wq.eq("year", year);
    const { data: w } = await wq.order("created_at", { ascending: false }).limit(1000);
    works = (w ?? []) as Work[];
    const { data: pm } = await sb.from("plc_members").select("plc_id").eq("staff_id", id).limit(2000);
    const pids = [...new Set((pm ?? []).map((m) => m.plc_id as string))];
    for (let i = 0; i < pids.length; i += 200) {
      let pq = sb.from("plc_records").select("id, title, act_date, hours, group_name, status, year").in("id", pids.slice(i, i + 200)).neq("status", "draft");
      if (year) pq = pq.eq("year", year);
      const { data } = await pq;
      plcs.push(...((data ?? []) as Plc[]));
    }
    plcs = plcs.sort((a, b) => b.act_date.localeCompare(a.act_date));
  }
  const training = works.filter((w) => w.kind === "training");
  const research = works.filter((w) => w.kind === "research");
  const media = works.filter((w) => w.kind === "teaching_media");
  const trainHours = training.reduce((s, w) => s + Number(w.hours ?? 0), 0);
  const plcHours = plcs.reduce((s, p) => s + Number(p.hours ?? 0), 0);
  const top = [...own].sort((a, b) => weight(b) - weight(a))[0];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader title={school ? "แฟ้มผลงานโรงเรียน" : `แฟ้มผลงาน · ${title}`} module="achievements" back="/achievements" help="achievements" subtitle={sub}
        actions={
          <div className="flex flex-wrap gap-2">
            <PrintButton />
            {(self || school) && <LinkButton href={school ? "/achievements/new?cat=school_award" : "/achievements/new"} variant="secondary"><Plus size={20} weight="bold" /> บันทึกผลงาน</LinkButton>}
          </div>
        } />
      {person && (
        <div className="no-print flex items-center gap-3">
          <StaffAvatar person={person} size="lg" ring />
          <div><p className="text-lg font-semibold text-ink">{title}</p><p className="text-sm text-muted">{sub}</p></div>
        </div>
      )}
      <div className="print-only">
        <h1 className="text-center text-2xl font-bold">แฟ้มผลงาน{school ? "" : ` ${title}`}</h1>
        <p className="text-center">{school ? "" : `${sub} · `}{settings?.school_name}{year ? ` · ปีการศึกษา ${year}` : " · ทุกปีการศึกษา"}</p>
      </div>

      {years.length > 1 && (
        <nav aria-label="เลือกปีการศึกษา" className="no-print flex flex-wrap gap-2">
          <Link href={`/achievements/portfolio/${id}`} className={`flex min-h-11 items-center rounded-xl border px-3 font-semibold ${!year ? "border-amber-700 bg-amber-50 text-amber-900" : "border-line bg-white"}`}>ทุกปี</Link>
          {years.map((y) => <Link key={y} href={`/achievements/portfolio/${id}?y=${y}`} className={`flex min-h-11 items-center rounded-xl border px-3 font-semibold ${year === y ? "border-amber-700 bg-amber-50 text-amber-900" : "border-line bg-white"}`}>{y}</Link>)}
        </nav>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={school ? "ผลงานโรงเรียน" : "ผลงาน / รางวัล"} value={own.length} sub={top ? headline(top) || CATEGORIES[top.category]?.short : undefined} tone="amber" />
        {school ? (
          <>
            <Stat label="ระดับชาติขึ้นไป" value={own.filter((r) => (LEVELS[r.level ?? ""]?.rank ?? 0) >= 6).length} tone="orange" />
            <Stat label="ระดับจังหวัด / ภาค" value={own.filter((r) => ["province", "region"].includes(r.level ?? "")).length} tone="blue" />
            <Stat label="ระดับเขต / เครือข่าย" value={own.filter((r) => ["area", "network"].includes(r.level ?? "")).length} tone="green" />
          </>
        ) : (
          <>
            <Stat label="ฝึกสอน / สนับสนุน" value={coached.length} sub="ผลงานนักเรียนหรือทีม" tone="orange" />
            {canSeeOther && <Stat label="อบรม / พัฒนาตนเอง" value={`${trainHours.toLocaleString("th-TH")} ชม.`} sub={`${training.length} รายการ`} tone="blue" />}
            {canSeeOther && <Stat label="PLC" value={`${plcHours.toLocaleString("th-TH")} ชม.`} sub={`${plcs.length} ครั้ง`} tone="green" />}
          </>
        )}
      </div>

      <Section title={school ? "ผลงานของโรงเรียน" : "ผลงาน / รางวัลที่ได้รับ"} empty={self ? "ยังไม่มีผลงาน — กด “บันทึกผลงาน” เพื่อเพิ่ม" : "ยังไม่มีผลงานที่ยืนยันแล้ว"}>
        {own.length > 0 && <AchList rows={own} showStatus={self || reviewer} />}
      </Section>
      {!school && coached.length > 0 && (
        <Section title="ผลงานนักเรียน / ทีมที่ฝึกสอนหรือสนับสนุน" empty="">
          <AchList rows={coached} showStatus={self || reviewer} roleOf={(aid) => PERSON_ROLES[roleOf(aid)]}
            who={(aid) => (people.get(aid) ?? []).filter((p) => p.role === "awardee").map((p) => p.name)} />
        </Section>
      )}
      {!school && canSeeOther && (
        <>
          <Section title={`อบรม / พัฒนาตนเอง (${training.length} รายการ · ${trainHours.toLocaleString("th-TH")} ชั่วโมง)`} empty="ไม่มีรายการที่อนุมัติแล้ว" link="/training">
            {training.length > 0 && (
              <ul className="flex flex-col divide-y divide-line">
                {training.map((w) => (
                  <li key={w.id} className="flex flex-wrap justify-between gap-x-3 py-2">
                    <span className="font-medium">{w.title}{w.details?.organizer ? <span className="font-normal text-muted"> · {w.details.organizer}</span> : null}</span>
                    <span className="text-muted">{w.start_date ? formatThaiDate(w.start_date) : `${w.term}/${w.year}`}{w.hours ? ` · ${w.hours} ชม.` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title={`วิจัยในชั้นเรียน (${research.length})`} empty="ไม่มีรายการที่อนุมัติแล้ว" link="/research">
            {research.length > 0 && <SimpleList rows={research.map((w) => ({ id: w.id, title: w.title, meta: `ภาคเรียนที่ ${w.term}/${w.year}` }))} />}
          </Section>
          <Section title={`สื่อการเรียนรู้ (${media.length})`} empty="ไม่มีรายการที่อนุมัติแล้ว" link="/library">
            {media.length > 0 && <SimpleList rows={media.map((w) => ({ id: w.id, title: w.title, meta: [w.media_type, `${w.term}/${w.year}`].filter(Boolean).join(" · ") }))} />}
          </Section>
          <Section title={`PLC ชุมชนการเรียนรู้ (${plcs.length} ครั้ง · ${plcHours.toLocaleString("th-TH")} ชั่วโมง)`} empty="ยังไม่มีบันทึก PLC ที่เป็นสมาชิก" link="/plc">
            {plcs.length > 0 && <SimpleList rows={plcs.map((p) => ({ id: p.id, title: p.title, meta: `${formatThaiDate(p.act_date)}${p.hours ? ` · ${p.hours} ชม.` : ""} · ${p.group_name}`, href: `/plc/${p.id}` }))} />}
          </Section>
        </>
      )}
      {!school && !canSeeOther && <p className="text-sm text-muted">ข้อมูลอบรม วิจัย สื่อ และ PLC แสดงเฉพาะเจ้าของแฟ้มและผู้บริหาร</p>}
      <p className="print-only text-sm">พิมพ์จากระบบสารสนเทศนักเรียน TSR-SIS · ผลงานที่ยังไม่ยืนยันมีเครื่องหมาย (รอตรวจสอบ)</p>
    </div>
  );
}

function Section({ title, empty, link, children }: { title: string; empty: string; link?: string; children: React.ReactNode }) {
  return (
    <Card className="print-card flex flex-col gap-2 break-inside-avoid-page">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        {link && <Link href={link} className="no-print text-sm font-semibold text-navy-700 underline">เปิดระบบ</Link>}
      </div>
      {children || (empty && <p className="text-muted">{empty}</p>)}
    </Card>
  );
}

function AchList({ rows, showStatus, roleOf, who }: { rows: AchRow[]; showStatus: boolean; roleOf?: (id: string) => string; who?: (id: string) => string[] }) {
  return (
    <ol className="flex flex-col divide-y divide-line">
      {rows.map((r) => {
        const names = who?.(r.id) ?? [];
        return (
          <li key={r.id} className="flex flex-col gap-0.5 py-2">
            <Link href={`/achievements/${r.id}`} className="font-semibold text-navy-700 hover:underline">{r.title}</Link>
            <span className="text-sm">
              {[headline(r), CATEGORIES[r.category]?.short, r.organizer, formatThaiDate(r.award_date)].filter(Boolean).join(" · ")}
              {r.for_school && <Buildings size={14} className="ml-1 inline text-sky-700" aria-label="ผลงานโรงเรียน" />}
              {showStatus && r.status !== "verified" && <span className="ml-1 font-semibold text-amber-800">({STATUS[r.status]?.label})</span>}
            </span>
            {(roleOf || names.length > 0) && <span className="text-sm text-muted">{roleOf?.(r.id)}{names.length ? ` · ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` และอีก ${names.length - 3} คน` : ""}` : ""}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function SimpleList({ rows }: { rows: { id: string; title: string; meta: string; href?: string }[] }) {
  return (
    <ul className="flex flex-col divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap justify-between gap-x-3 py-2">
          {r.href ? <Link href={r.href} className="font-medium text-navy-700 hover:underline">{r.title}</Link> : <span className="font-medium">{r.title}</span>}
          <span className="text-muted">{r.meta}</span>
        </li>
      ))}
    </ul>
  );
}
