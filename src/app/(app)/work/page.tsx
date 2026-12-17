import Link from "next/link";
import { StaffAvatar } from "@/components/staff-avatar";
import { Books, Exam, FileText, Plus, CaretRight, Tray, UploadSimple } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState, LinkButton, LinkTabs, SectionTitle, Stat } from "@/components/ui";
import { formatThaiDate, THAI_MONTHS } from "@/lib/thai-date";
import { LEARNING_AREAS, SUBMIT_KINDS, WORK_KINDS, WORK_STATUS, trackStatus, type WorkKind, type WorkStatus } from "@/lib/work";

/** ประเภทงานของเมนูนี้ (รายงานพัฒนาตนเองอยู่เมนู "พัฒนาตนเอง") */
const isSubmitKind = (v: unknown): v is WorkKind => (SUBMIT_KINDS as readonly unknown[]).includes(v);
import { canReviewWork, canViewAllWork, fullName, termContext, type StaffName, type TermOpt } from "./data";
import { ExportButton } from "./export-button";
import { StatusBadge } from "./status-badge";
import { withBase } from "@/lib/base-path";

export const metadata = { title: "ส่งแผน / บันทึก / สื่อ" };

type SP = { t?: string; k?: string; p?: string; a?: string; g?: string; s?: string; q?: string; m?: string; f?: string };
type Row = {
  id: string; kind: WorkKind; status: WorkStatus; title: string; subject_code: string | null; learning_area: string | null;
  grade_label: string | null; submitted_at: string | null; created_at: string; reviewed_at: string | null; staff_id: string;
  staff: (StaffName & { position: string | null; academic_rank: string | null }) | null;
};
const SELECT = "id, kind, status, title, subject_code, learning_area, grade_label, submitted_at, created_at, reviewed_at, staff_id, staff:staff!work_submissions_staff_id_fkey(id, prefix, first_name, last_name, position, academic_rank, photo_file_id)";
type SB = Awaited<ReturnType<typeof supabaseServer>>;

/** วันที่ (ปี-เดือน) ตามเวลาประเทศไทย */
const bkkMonth = (ts: string) => new Date(new Date(ts).getTime() + 7 * 3600_000).toISOString().slice(0, 7);
const bkkDate = (ts: string | null) => (ts ? new Date(new Date(ts).getTime() + 7 * 3600_000).toISOString().slice(0, 10) : null);

export default async function WorkPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  const reviewer = canReviewWork(profile);
  const viewer = canViewAllWork(profile);
  const tabIds = viewer ? (reviewer ? ["queue", "all", "track", "stats", "mine"] : ["all", "track", "stats", "mine"]) : ["mine"];
  const tab = tabIds.includes(sp.t ?? "") ? sp.t! : tabIds[0];
  const terms = await termContext(sp.p);
  const sb = await supabaseServer();
  const label: Record<string, string> = { queue: "รอตรวจ", all: "คลังงาน", track: "ติดตามการส่ง", stats: "สถิติ", mine: "งานของฉัน", requests: "คำขอไฟล์วิจัย" };
  const approver = profile?.saraban_role === "director" || (profile?.roles ?? []).includes("admin");
  const tabLinks = tabIds.map((id) => ({ id, label: label[id], href: `/work?t=${id}` }));
  if (approver) tabLinks.splice(tabIds.indexOf("mine"), 0, { id: "requests", label: label.requests, href: "/work/requests" });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="ส่งแผน / บันทึก / สื่อ / วิจัย" module="work" help="work"
        subtitle={reviewer ? "ตรวจและอนุมัติแผนการจัดการเรียนรู้ บันทึกหลังสอน สื่อ และงานวิจัยในชั้นเรียน" : "ส่งแผนการจัดการเรียนรู้ บันทึกหลังสอน สื่อ และงานวิจัยในชั้นเรียนให้ผู้บริหารตรวจ"}
        actions={
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>a]:justify-center">
            <LinkButton href="/work/new?kind=lesson_plan" variant="secondary"><Plus size={20} weight="bold" /> ส่งแผนฯ</LinkButton>
            <LinkButton href="/work/new?kind=post_teaching" variant="secondary"><Plus size={20} weight="bold" /> ส่งบันทึกฯ</LinkButton>
            <LinkButton href="/work/new?kind=teaching_media" variant="secondary"><Plus size={20} weight="bold" /> ส่งสื่อฯ</LinkButton>
            <LinkButton href="/work/new?kind=research" variant="secondary"><Plus size={20} weight="bold" /> ส่งวิจัย</LinkButton>
            <LinkButton href="/library" variant="secondary"><Books size={20} /> คลังสื่อ</LinkButton>
            <LinkButton href="/research" variant="secondary"><Exam size={20} /> คลังวิจัย</LinkButton>
          </div>
        } />
      {tabLinks.length > 1 && <LinkTabs tabs={tabLinks} current={tab} />}
      {tab === "mine" && <Mine sb={sb} staffId={profile?.id ?? ""} terms={terms.options} selected={terms.selected} />}
      {tab === "queue" && <Queue sb={sb} kind={sp.k} />}
      {tab === "all" && <Archive sb={sb} sp={sp} terms={terms.options} selected={terms.selected} reviewer={reviewer} />}
      {tab === "track" && <Track sb={sb} sp={sp} terms={terms.options} selected={terms.selected} />}
      {tab === "stats" && <Stats sb={sb} terms={terms.options} selected={terms.selected} />}
      {viewer && reviewer && tab === "stats" && (
        <p className="text-center text-sm text-muted">
          ย้ายข้อมูลจากระบบเดิม (Google Sheet): <Link href="/work/import" className="font-semibold text-navy-700 underline">นำเข้าข้อมูล</Link>
        </p>
      )}
    </div>
  );
}

function TermSelect({ terms, selected, keep }: { terms: TermOpt[]; selected: TermOpt; keep: Record<string, string | undefined> }) {
  return (
    <form className="flex flex-wrap items-end gap-2" action={withBase("/work")}>
      {Object.entries(keep).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <label className="flex flex-col gap-1 text-sm font-semibold">ภาคเรียน
        <select name="p" defaultValue={selected.key} className="field-input min-w-48">
          {terms.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
      </label>
      <button className="min-h-11 rounded-xl bg-navy-700 px-4 font-bold text-white">แสดง</button>
    </form>
  );
}


function WorkList({ rows, showOwner }: { rows: Row[]; showOwner?: boolean }) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/work/${r.id}`} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-[0_2px_12px_rgba(30,58,138,0.07)] hover:bg-sky-50">
            {showOwner && r.staff ? <StaffAvatar person={r.staff} size="md" /> : (
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: WORK_KINDS[r.kind].color }}>
                <FileText size={22} weight="bold" />
              </span>
            )}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold">{r.title}</span>
              <span className="truncate text-sm text-muted">
                {showOwner && <>{fullName(r.staff)} · </>}
                {WORK_KINDS[r.kind].short}{r.grade_label ? ` · ${r.grade_label}` : ""}{r.learning_area ? ` · ${r.learning_area}` : ""}
                {r.submitted_at ? ` · ส่ง ${formatThaiDate(bkkDate(r.submitted_at))}` : ""}
              </span>
            </span>
            <StatusBadge status={r.status} />
            <CaretRight size={18} className="shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Mine({ sb, staffId, terms, selected }: { sb: SB; staffId: string; terms: TermOpt[]; selected: TermOpt }) {
  const { data } = await sb.from("work_submissions").select(SELECT).eq("staff_id", staffId).neq("kind", "training")
    .eq("year", selected.year).eq("term", selected.term).order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as Row[];
  const returned = rows.filter((r) => r.status === "returned");
  return (
    <>
      <TermSelect terms={terms} selected={selected} keep={{ t: "mine" }} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
        <Stat label="แผนฯ ที่ส่ง" value={rows.filter((r) => r.kind === "lesson_plan" && r.status !== "draft").length} tone="blue" />
        <Stat label="บันทึกฯ ที่ส่ง" value={rows.filter((r) => r.kind === "post_teaching" && r.status !== "draft").length} tone="gray" />
        <Stat label="สื่อฯ ที่ส่ง" value={rows.filter((r) => r.kind === "teaching_media" && r.status !== "draft").length} tone="orange" />
        <Stat label="วิจัยที่ส่ง" value={rows.filter((r) => r.kind === "research" && r.status !== "draft").length} tone="amber" />
        <Stat label="อนุมัติแล้ว" value={rows.filter((r) => r.status === "approved").length} tone="green" />
        <Stat label="ต้องแก้ไข" value={returned.length} tone="red" />
      </div>
      {returned.length > 0 && (
        <Card className="border-2 border-red-200">
          <SectionTitle>ผู้บริหารส่งคืนให้แก้ไข</SectionTitle>
          <WorkList rows={returned} />
        </Card>
      )}
      {!rows.length ? (
        <EmptyState icon={<UploadSimple size={40} className="text-sky-400" />} title={`ยังไม่มีงานใน${selected.label}`}
          action={<LinkButton href="/work/new?kind=lesson_plan"><Plus size={20} weight="bold" /> ส่งแผนการจัดการเรียนรู้</LinkButton>}>
          กดปุ่ม &quot;ส่งแผนฯ&quot; &quot;ส่งบันทึกฯ&quot; &quot;ส่งสื่อฯ&quot; หรือ &quot;ส่งวิจัย&quot; ด้านบน ผู้บริหารจะได้รับแจ้งเตือนทันที
        </EmptyState>
      ) : (
        (SUBMIT_KINDS as readonly WorkKind[]).map((k) => {
          const list = rows.filter((r) => r.kind === k && r.status !== "returned");
          return list.length ? <section key={k}><SectionTitle>{WORK_KINDS[k].label} ({list.length})</SectionTitle><WorkList rows={list} /></section> : null;
        })
      )}
    </>
  );
}

async function Queue({ sb, kind }: { sb: SB; kind?: string }) {
  const { data } = await sb.from("work_submissions").select(SELECT).eq("status", "pending").neq("kind", "training").order("submitted_at", { ascending: true }).limit(500);
  const all = (data ?? []) as unknown as Row[];
  const k = isSubmitKind(kind) ? kind : null;
  const rows = k ? all.filter((r) => r.kind === k) : all;
  const n = (x: WorkKind) => all.filter((r) => r.kind === x).length;
  return (
    <>
      <LinkTabs variant="filter" label="ประเภทงาน" current={k ?? "all"} tabs={[
        { id: "all", label: `ทั้งหมด (${all.length})`, href: "/work?t=queue" },
        { id: "lesson_plan", label: `แผนฯ (${n("lesson_plan")})`, href: "/work?t=queue&k=lesson_plan" },
        { id: "post_teaching", label: `บันทึกฯ (${n("post_teaching")})`, href: "/work?t=queue&k=post_teaching" },
        { id: "teaching_media", label: `สื่อฯ (${n("teaching_media")})`, href: "/work?t=queue&k=teaching_media" },
        { id: "research", label: `วิจัย (${n("research")})`, href: "/work?t=queue&k=research" },
      ]} />
      {rows.length ? <WorkList rows={rows} showOwner /> : (
        <EmptyState icon={<Tray size={40} className="text-green-500" />} title="ไม่มีงานรอตรวจ">ตรวจครบทุกงานแล้ว เมื่อครูส่งงานใหม่จะแจ้งเตือนบนมือถือ</EmptyState>
      )}
    </>
  );
}

async function Archive({ sb, sp, terms, selected, reviewer }: { sb: SB; sp: SP; terms: TermOpt[]; selected: TermOpt; reviewer: boolean }) {
  const k = isSubmitKind(sp.k) ? sp.k : "lesson_plan";
  let q = sb.from("work_submissions").select(SELECT).eq("kind", k).eq("year", selected.year).eq("term", selected.term).neq("status", "draft");
  if (sp.a) q = q.eq("learning_area", sp.a);
  if (sp.s && sp.s in WORK_STATUS) q = q.eq("status", sp.s);
  const { data } = await q.order("submitted_at", { ascending: false }).limit(2000);
  let rows = (data ?? []) as unknown as Row[];
  if (sp.g) rows = rows.filter((r) => r.grade_label === sp.g);
  if (sp.m) rows = rows.filter((r) => r.submitted_at && bkkMonth(r.submitted_at) === sp.m);
  const qq = sp.q?.trim().toLowerCase();
  if (qq) rows = rows.filter((r) => `${fullName(r.staff)} ${r.title} ${r.subject_code ?? ""}`.toLowerCase().includes(qq));
  const months = [...new Set(((data ?? []) as unknown as Row[]).map((r) => r.submitted_at && bkkMonth(r.submitted_at)).filter(Boolean) as string[])].sort().reverse();
  const grades = [...new Set(((data ?? []) as unknown as Row[]).map((r) => r.grade_label).filter(Boolean) as string[])].sort();
  const exportRows: (string | number | null)[][] = [["วันที่ส่ง", "ครูผู้สอน", "กลุ่มสาระ", "ระดับชั้น", "รหัสวิชา", "รายวิชา/หน่วย", "สถานะ", "วันที่ตรวจ"],
    ...rows.map((r) => [bkkDate(r.submitted_at), fullName(r.staff), r.learning_area, r.grade_label, r.subject_code, r.title, WORK_STATUS[r.status].label, bkkDate(r.reviewed_at)])];
  return (
    <>
      <LinkTabs variant="filter" label="ประเภทงาน" current={k} tabs={(SUBMIT_KINDS as readonly WorkKind[]).map((x) => ({ id: x, label: WORK_KINDS[x].label, href: `/work?t=all&k=${x}&p=${selected.key}` }))} />
      <Card>
        <form className="grid grid-cols-2 gap-2 md:grid-cols-6" action={withBase("/work")}>
          <input type="hidden" name="t" value="all" /><input type="hidden" name="k" value={k} />
          <select name="p" defaultValue={selected.key} className="field-input" aria-label="ภาคเรียน">{terms.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
          <select name="a" defaultValue={sp.a ?? ""} className="field-input" aria-label="กลุ่มสาระ"><option value="">ทุกกลุ่มสาระ</option>{LEARNING_AREAS.map((a) => <option key={a}>{a}</option>)}</select>
          <select name="g" defaultValue={sp.g ?? ""} className="field-input" aria-label="ระดับชั้น"><option value="">ทุกระดับชั้น</option>{grades.map((g) => <option key={g}>{g}</option>)}</select>
          <select name="m" defaultValue={sp.m ?? ""} className="field-input" aria-label="เดือนที่ส่ง"><option value="">ทุกเดือน</option>{months.map((m) => <option key={m} value={m}>{THAI_MONTHS[Number(m.slice(5)) - 1]} {Number(m.slice(0, 4)) + 543}</option>)}</select>
          <select name="s" defaultValue={sp.s ?? ""} className="field-input" aria-label="สถานะ"><option value="">ทุกสถานะ</option>{(["pending", "approved", "returned"] as WorkStatus[]).map((s) => <option key={s} value={s}>{WORK_STATUS[s].label}</option>)}</select>
          <input name="q" defaultValue={sp.q ?? ""} placeholder="ชื่อครู / หน่วย" className="field-input" aria-label="ค้นหา" />
          <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-6">
            <button className="min-h-11 rounded-xl bg-navy-700 px-4 font-bold text-white">ค้นหา</button>
            <span className="text-sm text-muted">พบ {rows.length} รายการ</span>
            <span className="ml-auto"><ExportButton filename={`${WORK_KINDS[k].label}-${selected.key}`} sheet={WORK_KINDS[k].label} rows={exportRows} widths={[12, 26, 24, 9, 12, 50, 14, 12]} /></span>
          </div>
        </form>
      </Card>
      {rows.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ตาราง (เลื่อนซ้าย-ขวาได้)">
          <table className="data-table">
            <thead><tr><th>ครูผู้สอน</th><th>กลุ่มสาระ</th><th>ชั้น</th><th>{k === "teaching_media" ? "ชื่อสื่อ" : k === "research" ? "ชื่องานวิจัย" : "รายวิชา/หน่วย"}</th><th>วันที่ส่ง</th><th>สถานะ</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap"><span className="flex items-center gap-2"><StaffAvatar person={r.staff} size="xs" />{fullName(r.staff)}</span></td>
                  <td>{r.learning_area ?? "-"}</td>
                  <td className="whitespace-nowrap">{r.grade_label ?? "-"}</td>
                  <td><Link href={`/work/${r.id}`} className="font-semibold text-navy-700 hover:underline">{r.subject_code ? `${r.subject_code} ` : ""}{r.title}</Link></td>
                  <td className="whitespace-nowrap">{formatThaiDate(bkkDate(r.submitted_at))}</td>
                  <td><StatusBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="ไม่พบงานตามเงื่อนไข">ลองเปลี่ยนภาคเรียนหรือล้างตัวกรอง{reviewer ? " · ข้อมูลจากระบบเดิมนำเข้าได้ที่แท็บสถิติ" : ""}</EmptyState>}
    </>
  );
}

type Teacher = StaffName & { id: string; position: string | null; academic_rank: string | null; learning_area: string | null; saraban_role: string };

async function Track({ sb, sp, terms, selected }: { sb: SB; sp: SP; terms: TermOpt[]; selected: TermOpt }) {
  const [{ data: subs }, { data: staff }] = await Promise.all([
    sb.from("work_submissions").select("staff_id, kind, submitted_at").eq("year", selected.year).neq("kind", "training").eq("term", selected.term).neq("status", "draft").limit(10000),
    sb.from("staff").select("id, prefix, first_name, last_name, position, academic_rank, learning_area, saraban_role, photo_file_id").eq("active", true).eq("approved", true),
  ]);
  const all = (subs ?? []) as { staff_id: string; kind: WorkKind; submitted_at: string | null }[];
  const months = [...new Set(all.map((s) => s.submitted_at && bkkMonth(s.submitted_at)).filter(Boolean) as string[])].sort();
  const m = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : "";
  const inMonth = m ? all.filter((s) => s.submitted_at && bkkMonth(s.submitted_at) === m) : all;
  const submitters = new Set(all.map((s) => s.staff_id));
  // ครูที่ต้องส่งงาน: มีกลุ่มสาระและไม่ใช่ผู้อำนวยการ หรือเคยส่งงานในภาคนี้
  const teachers = ((staff ?? []) as Teacher[])
    .filter((t) => (t.learning_area && t.saraban_role !== "director") || submitters.has(t.id))
    .filter((t) => !sp.a || t.learning_area === sp.a);
  const rows = teachers.map((t) => {
    const mine = inMonth.filter((s) => s.staff_id === t.id);
    const plans = mine.filter((s) => s.kind === "lesson_plan").length;
    const records = mine.filter((s) => s.kind === "post_teaching").length;
    const media = mine.filter((s) => s.kind === "teaching_media").length;
    const last = mine.map((s) => s.submitted_at ?? "").sort().pop() || null;
    return { t, plans, records, media, total: plans + records + media, st: trackStatus(plans, records, media), last };
  }).filter((r) => !sp.f || (sp.f === "none" ? r.total === 0 : sp.f === "missing" ? r.st.tone !== "green" : r.st.tone === "green"))
    .sort((a, b) => a.total - b.total || fullName(a.t).localeCompare(fullName(b.t), "th"));
  const scope = m ? `เดือน${THAI_MONTHS[Number(m.slice(5)) - 1]} ${Number(m.slice(0, 4)) + 543}` : selected.label;
  const exportRows: (string | number | null)[][] = [["ชื่อ-สกุล", "ตำแหน่ง/วิทยฐานะ", "กลุ่มสาระ", "แผนฯ ที่ส่ง", "บันทึกฯ ที่ส่ง", "สื่อฯ ที่ส่ง", "ส่งล่าสุด", "สถานะ"],
    ...rows.map((r) => [fullName(r.t), [r.t.position, r.t.academic_rank].filter(Boolean).join(" "), r.t.learning_area, r.plans, r.records, r.media, bkkDate(r.last), r.st.label])];
  const total = teachers.length;
  const sent = (k: WorkKind) => teachers.filter((t) => inMonth.some((s) => s.staff_id === t.id && s.kind === k)).length;
  const withPlan = sent("lesson_plan"), withRec = sent("post_teaching"), withMedia = sent("teaching_media");
  const sub = (n: number) => `${total ? Math.round((n / total) * 100) : 0}% · ยังไม่ส่ง ${total - n} คน`;
  const nothing = teachers.filter((t) => !inMonth.some((s) => s.staff_id === t.id)).length;
  return (
    <>
      <Card>
        <form className="grid grid-cols-2 gap-2 md:grid-cols-5" action={withBase("/work")}>
          <input type="hidden" name="t" value="track" />
          <select name="p" defaultValue={selected.key} className="field-input" aria-label="ภาคเรียน">{terms.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
          <select name="m" defaultValue={m} className="field-input" aria-label="ประจำเดือน"><option value="">รวมทั้งภาคเรียน</option>{months.map((x) => <option key={x} value={x}>{THAI_MONTHS[Number(x.slice(5)) - 1]} {Number(x.slice(0, 4)) + 543}</option>)}</select>
          <select name="f" defaultValue={sp.f ?? ""} className="field-input" aria-label="สถานะการส่ง">
            <option value="">ครูทุกคน</option><option value="missing">ยังส่งไม่ครบ 3 อย่าง</option><option value="none">ยังไม่ส่งเลย</option><option value="both">ส่งครบแล้ว</option>
          </select>
          <select name="a" defaultValue={sp.a ?? ""} className="field-input" aria-label="กลุ่มสาระ"><option value="">ทุกกลุ่มสาระ</option>{LEARNING_AREAS.map((a) => <option key={a}>{a}</option>)}</select>
          <button className="min-h-11 rounded-xl bg-navy-700 px-4 font-bold text-white">แสดง</button>
        </form>
      </Card>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Stat label="ครูที่ต้องส่ง" value={total} sub="ไม่รวมผู้อำนวยการ" tone="gray" />
        <Stat label="ส่งแผนฯ แล้ว" value={withPlan} sub={sub(withPlan)} tone="blue" />
        <Stat label="ส่งบันทึกฯ แล้ว" value={withRec} sub={sub(withRec)} tone="green" />
        <Stat label="ส่งสื่อฯ แล้ว" value={withMedia} sub={sub(withMedia)} tone="orange" />
        <Stat label="ยังไม่ส่งเลย" value={nothing} sub="ไม่ได้ส่งงานใดเลย" tone="red" />
      </div>
      <SectionTitle action={<ExportButton filename={`ติดตามการส่งงาน-${m || selected.key}`} sheet="ติดตามการส่งงาน" rows={exportRows} widths={[28, 28, 26, 10, 10, 10, 12, 20]} />}>
        การส่งงาน{scope}
      </SectionTitle>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="ตาราง (เลื่อนซ้าย-ขวาได้)">
        <table className="data-table">
          <thead><tr><th>#</th><th>ชื่อ-สกุล</th><th>ตำแหน่ง/วิทยฐานะ</th><th>กลุ่มสาระ</th><th className="text-right">แผนฯ</th><th className="text-right">บันทึกฯ</th><th className="text-right">สื่อฯ</th><th>ส่งล่าสุด</th><th>สถานะ</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.t.id}>
                <td>{i + 1}</td>
                <td className="whitespace-nowrap font-semibold"><span className="flex items-center gap-2"><StaffAvatar person={r.t} size="sm" />{fullName(r.t)}</span></td>
                <td>{[r.t.position, r.t.academic_rank].filter(Boolean).join(" ") || "-"}</td>
                <td>{r.t.learning_area ?? "-"}</td>
                <td className="text-right font-bold text-blue-800">{r.plans}</td>
                <td className="text-right font-bold text-violet-800">{r.records}</td>
                <td className="text-right font-bold text-orange-800">{r.media}</td>
                <td className="whitespace-nowrap">{formatThaiDate(bkkDate(r.last))}</td>
                <td className="whitespace-nowrap"><Badge tone={r.st.tone}>{r.st.label}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function Stats({ sb, terms, selected }: { sb: SB; terms: TermOpt[]; selected: TermOpt }) {
  const { data } = await sb.from("work_submissions").select("kind, status, learning_area, staff_id, staff:staff!work_submissions_staff_id_fkey(prefix, first_name, last_name, position, academic_rank)").neq("kind", "training")
    .eq("year", selected.year).eq("term", selected.term).neq("status", "draft").limit(10000);
  const rows = (data ?? []) as unknown as Pick<Row, "kind" | "status" | "learning_area" | "staff_id" | "staff">[];
  const of = (k: WorkKind) => rows.filter((r) => r.kind === k);
  const count = (list: typeof rows, s: WorkStatus) => list.filter((r) => r.status === s).length;
  const top = (k: WorkKind) => {
    const m = new Map<string, { name: string; n: number }>();
    for (const r of of(k)) { const e = m.get(r.staff_id) ?? { name: fullName(r.staff), n: 0 }; e.n++; m.set(r.staff_id, e); }
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 5);
  };
  const group = (key: (r: (typeof rows)[number]) => string) => {
    const m = new Map<string, number>();
    for (const r of of("lesson_plan")) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const byArea = group((r) => r.learning_area ?? "ไม่ระบุ");
  const byRank = group((r) => [r.staff?.position, r.staff?.academic_rank].filter(Boolean).join(" ") || "ไม่ระบุตำแหน่ง");
  const plans = of("lesson_plan"), recs = of("post_teaching");
  return (
    <>
      <TermSelect terms={terms} selected={selected} keep={{ t: "stats" }} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Stat label="ส่งแผนการสอนทั้งหมด" value={plans.length} tone="blue" />
        <Stat label="แผนฯ ที่อนุมัติแล้ว" value={count(plans, "approved")} tone="green" />
        <Stat label="แผนฯ รอตรวจ/แก้ไข" value={count(plans, "pending") + count(plans, "returned")} tone="orange" />
        <Stat label="ส่งบันทึกหลังสอน" value={recs.length} tone="gray" />
        <Stat label="บันทึกฯ รอตรวจ" value={count(recs, "pending")} tone="red" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {(SUBMIT_KINDS as readonly WorkKind[]).map((k) => (
          <Card key={k}>
            <SectionTitle>5 อันดับส่ง{WORK_KINDS[k].label}สูงสุด</SectionTitle>
            {top(k).length ? (
              <ol className="flex flex-col gap-2">
                {top(k).map((t, i) => (
                  <li key={t.name} className="flex items-center gap-3">
                    <span className="flex size-7 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-900">{i + 1}</span>
                    <span className="flex-1">{t.name}</span>
                    <Badge tone={k === "lesson_plan" ? "blue" : "purple"}>{t.n} {WORK_KINDS[k].unit}</Badge>
                  </li>
                ))}
              </ol>
            ) : <p className="text-muted">ยังไม่มีข้อมูล</p>}
          </Card>
        ))}
        <Bars title="แผนการสอนแยกตามกลุ่มสาระ" data={byArea} color="#1D4ED8" />
        <Bars title="แผนการสอนแยกตามตำแหน่ง/วิทยฐานะ" data={byRank} color="#0F766E" />
      </div>
    </>
  );
}

function Bars({ title, data, color }: { title: string; data: [string, number][]; color: string }) {
  const max = Math.max(1, ...data.map((d) => d[1]));
  return (
    <Card>
      <SectionTitle>{title}</SectionTitle>
      {data.length ? (
        <ul className="flex flex-col gap-2">
          {data.map(([k, v]) => (
            <li key={k} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-2 text-sm">
              <span className="truncate" title={k}>{k}</span>
              <span className="h-3 rounded-full bg-slate-100"><span className="block h-3 rounded-full" style={{ width: `${(v / max) * 100}%`, background: color }} /></span>
              <span className="w-8 text-right font-bold">{v}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">ยังไม่มีข้อมูล</p>}
    </Card>
  );
}
