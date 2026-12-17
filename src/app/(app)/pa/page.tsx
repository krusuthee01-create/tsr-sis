import Link from "next/link";
import { StaffAvatar } from "@/components/staff-avatar";
import { CheckCircle, Circle, DownloadSimple, GearSix, ListChecks, Printer, SealCheck, Tray, UsersThree, XCircle } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState, LinkButton, LinkTabs, SectionTitle, Stat } from "@/components/ui";
import { withBase } from "@/lib/base-path";
import { todayISO } from "@/lib/thai-date";
import { fmt2, progressOf, ROUND_INFO, ROUNDS, roundStatus, SLOT_LABELS, SUB_STATUS, type PaSettings, type Round } from "@/lib/pa";
import { fullName } from "../work/data";
import {
  fileHref, isPaAdmin, memberName, PERSON_SELECT, SUB_SELECT, yearContext,
  type CommitteeRow, type ExternalRow, type Person, type ResultRow, type SB, type SubRow,
} from "./data";
import { SubList, SubmitForm, type SubItem } from "./views";
import { PaEvidenceCard } from "./evidence-card";

export const metadata = { title: "ส่งงาน / ประเมิน วPA" };

type SP = { y?: string; t?: string; r?: string; s?: string; f?: string };
const LABELS: Record<string, string> = { mine: "ของฉัน", evaluate: "ฉันเป็นกรรมการ", overview: "ภาพรวม", review: "รายการส่งงาน" };

const toItem = (s: SubRow, withOwner = false): SubItem => ({
  id: s.id, round: s.round, title: s.title, learning_area: s.learning_area, href: fileHref(s), is_file: Boolean(s.drive_file_id),
  file_name: s.file_name, status: s.status, review_note: s.review_note, created_at: s.created_at, legacy: Boolean(s.legacy_id),
  ...(withOwner ? { owner: fullName(s.staff) } : {}),
});

export default async function PaPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const [profile, sb] = await Promise.all([getProfile(), supabaseServer()]);
  const me = profile?.id ?? "";
  const admin = isPaAdmin(profile);
  const { year, years, settings } = await yearContext(sb, sp.y);
  const today = todayISO();

  const [{ data: memberRows }, { data: comm }, { data: ext }, { data: subs }, { data: res }, { data: scoreRows }, { data: forms }] = await Promise.all([
    sb.from("pa_members").select("staff_id, evaluate, learning_area").eq("year", year),
    sb.from("pa_committees").select("staff_id, slot, member_staff, member_external").eq("year", year),
    sb.from("pa_externals").select("id, name, position, organization, active"),
    sb.from("pa_submissions").select(SUB_SELECT).eq("year", year).order("created_at", { ascending: false }).limit(3000),
    sb.from("pa_results").select("staff_id, avg, passed, confirmed_at, acknowledged_at, legacy").eq("year", year),
    // คะแนนที่มองเห็นได้ตามสิทธิ์ — ใช้นับความคืบหน้า (กรรมการเห็นของตนเอง ผู้ดูแลเห็นทั้งหมด)
    sb.from("pa_scores").select("staff_id, slot, total, evaluator_staff").eq("year", year),
    sb.from("pa_forms").select("id, title, description, drive_file_id, external_url, file_name").order("sort").order("id"),
  ]);
  const members = (memberRows ?? []) as { staff_id: string; evaluate: boolean; learning_area: string | null }[];
  const committees = (comm ?? []) as CommitteeRow[];
  const externals = new Map(((ext ?? []) as ExternalRow[]).map((e) => [e.id, e]));
  const allSubs = (subs ?? []) as unknown as SubRow[];
  const results = new Map(((res ?? []) as ResultRow[]).map((r) => [r.staff_id, { ...r, avg: Number(r.avg) }]));
  const scores = (scoreRows ?? []) as { staff_id: string; slot: number; total: number; evaluator_staff: string | null }[];

  const isMember = members.some((m) => m.staff_id === me);
  const myAssign = committees.filter((c) => c.member_staff === me);
  const tabIds = [...(isMember || !admin ? ["mine"] : []), ...(myAssign.length ? ["evaluate"] : []), ...(admin ? ["overview", "review"] : [])];
  const tab = tabIds.includes(sp.t ?? "") ? sp.t! : tabIds[0];
  const href = (extra: Record<string, string>) => `/pa?${new URLSearchParams({ y: String(year), ...extra })}`;

  // บุคลากรที่เกี่ยวข้อง (ผู้ต้องส่ง + กรรมการ)
  const ids = [...new Set([...members.map((m) => m.staff_id), ...committees.map((c) => c.member_staff).filter((x): x is string => Boolean(x)), me].filter(Boolean))];
  const { data: ppl } = ids.length ? await sb.from("staff").select(PERSON_SELECT).in("id", ids) : { data: [] };
  const people = new Map(((ppl ?? []) as Person[]).map((p) => [p.id, p]));

  const status = Object.fromEntries(ROUNDS.map((r) => [r, roundStatus(settings, r, today)])) as Record<Round, ReturnType<typeof roundStatus>>;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="ส่งงาน / ประเมิน วPA" module="pa" help="pa"
        subtitle={admin ? "ติดตามการส่ง PA1–PA3 แต่งตั้งคณะกรรมการ ประเมินตามแบบ PA2 และยืนยันผลสรุป PA3" : "ส่งข้อตกลง (PA1) รายงานผล (PA2) ดูผลการประเมินและพิมพ์ใบสรุป PA3"}
        actions={admin ? <LinkButton href={`/pa/settings?y=${year}`} variant="secondary"><GearSix size={20} /> ตั้งค่า / กรรมการ</LinkButton> : undefined} />

      <div className="flex flex-wrap items-center gap-2">
        <YearSelect years={years} year={year} tab={tab} />
        <ul className="flex flex-wrap gap-2" aria-label="สถานะการเปิดรับ">
          {ROUNDS.map((r) => (
            <li key={r} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold ${status[r].open ? "bg-green-100 text-green-900" : "bg-slate-100 text-slate-700"}`}>
              {status[r].open ? <CheckCircle size={18} weight="fill" className="text-green-700" /> : <XCircle size={18} weight="fill" className="text-slate-500" />}
              {r} {status[r].open ? (status[r].range ? `เปิดรับ ${status[r].range}` : "เปิดรับ") : status[r].reason}
            </li>
          ))}
        </ul>
      </div>
      {tabIds.length > 1 && <LinkTabs tabs={tabIds.map((id) => ({ id, label: id === "evaluate" ? `${LABELS[id]} (${new Set(myAssign.map((c) => c.staff_id)).size})` : LABELS[id], href: href({ t: id }) }))} current={tab} />}

      {tab === "mine" && (
        <Mine year={year} me={me} isMember={isMember} settings={settings} status={status} people={people} externals={externals}
          subs={allSubs.filter((s) => s.staff_id === me)} committees={committees.filter((c) => c.staff_id === me)}
          result={results.get(me) ?? null} scored={scores.filter((s) => s.staff_id === me).length}
          area={members.find((m) => m.staff_id === me)?.learning_area ?? people.get(me)?.learning_area ?? ""}
          forms={(forms ?? []) as FormRow[]} />
      )}
      {tab === "evaluate" && <Evaluate year={year} assign={myAssign} committees={committees} people={people} subs={allSubs} results={results} scores={scores} />}
      {tab === "overview" && <Overview year={year} members={members} people={people} subs={allSubs} committees={committees} scores={scores} results={results} f={sp.f} href={href} />}
      {tab === "review" && <Review subs={allSubs} r={sp.r} s={sp.s} href={href} people={people} />}
      {tab === "review" && <ImportHint sb={sb} year={year} />}
    </div>
  );
}

function YearSelect({ years, year, tab }: { years: number[]; year: number; tab: string }) {
  return (
    <form className="flex items-center gap-2" action={withBase("/pa")}>
      <input type="hidden" name="t" value={tab} />
      <label htmlFor="pa-year" className="text-sm font-semibold">ปีงบประมาณ</label>
      <select id="pa-year" name="y" defaultValue={year} className="field-input w-auto">
        {years.map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
      <button type="submit" className="min-h-[2.875rem] rounded-xl border-[1.5px] border-slate-300 bg-white px-4 font-semibold">แสดง</button>
    </form>
  );
}

type FormRow = { id: number; title: string; description: string | null; drive_file_id: string | null; external_url: string | null; file_name: string | null };

function Forms({ forms }: { forms: FormRow[] }) {
  if (!forms.length) return null;
  return (
    <Card>
      <SectionTitle>แบบฟอร์ม / คู่มือ วPA</SectionTitle>
      <ul className="grid gap-2 sm:grid-cols-2">
        {forms.map((f) => (
          <li key={f.id}>
            <a href={f.drive_file_id ? withBase(`/pa/api/file/${f.id}?form=1`) : f.external_url ?? "#"} target="_blank" rel="noopener noreferrer"
              className="flex min-h-14 items-center gap-3 rounded-xl border-[1.5px] border-slate-200 bg-white px-3 py-2 hover:bg-slate-50">
              <DownloadSimple size={22} className="shrink-0 text-indigo-700" aria-hidden />
              <span className="min-w-0">
                <span className="block font-semibold">{f.title}</span>
                {f.description && <span className="block text-xs text-muted">{f.description}</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Mine({ year, me, isMember, settings, status, people, externals, subs, committees, result, scored, area, forms }: {
  year: number; me: string; isMember: boolean; settings: PaSettings | null; status: Record<Round, { open: boolean; reason: string }>;
  people: Map<string, Person>; externals: Map<number, ExternalRow>; subs: SubRow[]; committees: CommitteeRow[];
  result: (ResultRow & { avg: number }) | null; scored: number; area: string; forms: FormRow[];
}) {
  if (!isMember) {
    return (
      <>
        <Card>
          <EmptyState icon={<Tray size={40} className="text-slate-400" />} title={`ท่านไม่อยู่ในรายชื่อผู้ต้องส่ง วPA ปีงบประมาณ ${year}`}>
            หากต้องส่ง วPA ปีนี้ โปรดแจ้งผู้อำนวยการหรือผู้ดูแลระบบเพิ่มชื่อในหน้า ตั้งค่า › ผู้ต้องส่ง
          </EmptyState>
        </Card>
        <Forms forms={forms} />
      </>
    );
  }
  const rounds = new Set(subs.filter((s) => s.status !== "returned").map((s) => s.round));
  const steps = progressOf(rounds, scored, result);
  return (
    <>
      <Card>
        <ol className="grid gap-2 sm:grid-cols-3" aria-label="ความก้าวหน้า วPA">
          {steps.map((s, i) => (
            <li key={s.round} aria-current={s.state === "active" ? "step" : undefined}
              className={`flex items-center gap-3 rounded-2xl px-3 py-3 ${s.state === "done" ? "bg-green-100 text-green-900" : s.state === "active" ? "bg-indigo-700 text-white" : "border-[1.5px] border-line bg-white text-muted"}`}>
              <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${s.state === "done" ? "bg-green-600 text-white" : s.state === "active" ? "bg-indigo-200 text-indigo-950" : "bg-slate-100 text-slate-700"}`}>
                {s.state === "done" ? <CheckCircle size={24} weight="bold" /> : s.round}
              </span>
              <span className="min-w-0">
                <span className="block text-xs opacity-80">ขั้นที่ {i + 1} · {s.round}</span>
                <span className="block font-bold">{ROUND_INFO[s.round].short}</span>
                <span className="block text-sm">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold"><UsersThree size={18} className="mr-1 inline" aria-hidden />คณะกรรมการประเมินของฉัน:</span>
          {[1, 2, 3].map((slot) => (
            <span key={slot}>{slot}. {memberName(committees.find((c) => c.slot === slot), people, externals) ?? <span className="text-muted">รอแต่งตั้ง</span>}</span>
          ))}
        </div>
        {result && (
          <div className={`mt-3 flex flex-wrap items-center gap-3 rounded-2xl p-3 ${result.passed ? "bg-green-50" : "bg-red-50"}`}>
            <SealCheck size={32} weight="fill" className={result.passed ? "text-green-700" : "text-red-700"} aria-hidden />
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-bold">ผลการประเมิน: {result.passed ? "ผ่านเกณฑ์" : "ไม่ผ่านเกณฑ์"} · คะแนนเฉลี่ย {fmt2(result.avg)}</p>
              <p className="text-sm">{result.acknowledged_at ? "รับทราบผลแล้ว" : "โปรดเปิดดูรายละเอียดและกดรับทราบผล"}</p>
            </div>
            <LinkButton href={`/pa/result/${year}/${me}`} variant={result.acknowledged_at ? "secondary" : "primary"}><Printer size={20} /> ดูผล / พิมพ์ PA3</LinkButton>
          </div>
        )}
      </Card>

      <PaEvidenceCard staffId={me} year={year} note="ข้อมูลจากระบบอื่นที่กรรมการเห็นด้วย ใช้ประกอบการเขียนรายงาน PA2 ได้ ไม่ต้องแนบซ้ำ" collapsed />

      <Card>
        <SectionTitle>ส่งงาน วPA ปีงบประมาณ {year}</SectionTitle>
        {settings ? <SubmitForm year={year} open={status} defaultArea={area} /> : <p className="text-sm text-muted">ผู้ดูแลยังไม่ได้ตั้งค่ากำหนดการของปีงบประมาณนี้</p>}
      </Card>

      <Card>
        <SectionTitle>งานที่ส่งแล้ว ({subs.length})</SectionTitle>
        <SubList items={subs.map((s) => toItem(s))} role="owner" empty={<p className="text-sm text-muted">ยังไม่ได้ส่งงานในปีงบประมาณนี้</p>} />
      </Card>
      <Forms forms={forms} />
    </>
  );
}

function Evaluate({ year, assign, committees, people, subs, results, scores }: {
  year: number; assign: CommitteeRow[]; committees: CommitteeRow[]; people: Map<string, Person>; subs: SubRow[];
  results: Map<string, ResultRow & { avg: number }>; scores: { staff_id: string; slot: number; total: number; evaluator_staff: string | null }[];
}) {
  return (
    <Card>
      <SectionTitle>ผู้รับการประเมินที่ท่านเป็นกรรมการ</SectionTitle>
      <ul className="divide-y divide-slate-100">
        {assign.map((a) => {
          const p = people.get(a.staff_id);
          const mine = scores.find((s) => s.staff_id === a.staff_id && s.slot === a.slot);
          const res = results.get(a.staff_id);
          const files = subs.filter((s) => s.staff_id === a.staff_id && s.status !== "returned");
          const appointed = committees.filter((c) => c.staff_id === a.staff_id).length;
          return (
            <li key={`${a.staff_id}-${a.slot}`} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <StaffAvatar person={p} size="md" />
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-semibold">{fullName(p ?? null)}</p>
                  <p className="text-sm text-muted">{[p?.position, p?.academic_rank].filter(Boolean).join(" ") || "ครู"} · ท่านเป็น{SLOT_LABELS[a.slot]}</p>
                </div>
                {res ? <Badge tone={res.passed ? "green" : "red"}>ยืนยันผลแล้ว · {fmt2(res.avg)}</Badge>
                  : mine ? <Badge tone="blue">ท่านให้ {fmt2(Number(mine.total))} คะแนน</Badge> : <Badge tone="amber">รอท่านประเมิน</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {ROUNDS.map((r) => {
                  const f = files.find((s) => s.round === r);
                  return f ? (
                    <a key={r} href={f.drive_file_id ? withBase(fileHref(f)) : fileHref(f)} target="_blank" rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border-[1.5px] border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">
                      <CheckCircle size={16} weight="fill" className="text-green-600" aria-hidden /> {r}
                    </a>
                  ) : <span key={r} className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-slate-100 px-3 text-sm text-muted"><Circle size={16} aria-hidden /> {r} ยังไม่ส่ง</span>;
                })}
                <LinkButton href={`/pa/evaluate/${year}/${a.staff_id}`} size="sm" variant={mine || res ? "secondary" : "primary"} className="ml-auto">
                  <ListChecks size={18} /> {res ? "ดูแบบ PA2" : mine ? "แก้ไขการประเมิน" : "ประเมินตามแบบ PA2"}
                </LinkButton>
              </div>
              {appointed < 3 && <p className="text-xs text-amber-800">ผู้ดูแลแต่งตั้งกรรมการแล้ว {appointed}/3 ท่าน</p>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted">ท่านเห็นเฉพาะคะแนนของตนเองจนกว่าผู้ดูแลจะยืนยันผล</p>
    </Card>
  );
}

function Overview({ year, members, people, subs, committees, scores, results, f, href }: {
  year: number; members: { staff_id: string; evaluate: boolean }[]; people: Map<string, Person>; subs: SubRow[]; committees: CommitteeRow[];
  scores: { staff_id: string; slot: number; total: number }[]; results: Map<string, ResultRow & { avg: number }>; f?: string; href: (x: Record<string, string>) => string;
}) {
  if (!members.length) {
    return (
      <Card>
        <EmptyState icon={<UsersThree size={40} className="text-slate-400" />} title={`ยังไม่มีรายชื่อผู้ต้องส่ง วPA ปีงบประมาณ ${year}`}
          action={<LinkButton href={`/pa/settings?y=${year}`}><GearSix size={20} /> ตั้งค่าผู้ต้องส่ง</LinkButton>}>
          เพิ่มรายชื่อครูทั้งหมดได้ในคลิกเดียว แล้วแต่งตั้งคณะกรรมการ 3 ท่านต่อคน
        </EmptyState>
      </Card>
    );
  }
  const live = subs.filter((s) => s.status !== "returned");
  const rows = members.map((m) => {
    const has = new Set(live.filter((s) => s.staff_id === m.staff_id).map((s) => s.round));
    return {
      ...m, person: people.get(m.staff_id), has,
      appointed: committees.filter((c) => c.staff_id === m.staff_id).length,
      scored: scores.filter((s) => s.staff_id === m.staff_id).length,
      result: results.get(m.staff_id) ?? null,
    };
  }).sort((a, b) => (a.person?.first_name ?? "").localeCompare(b.person?.first_name ?? "", "th"));
  const n = rows.length;
  const evalRows = rows.filter((r) => r.evaluate);
  const cnt = (r: Round) => rows.filter((x) => x.has.has(r)).length;
  const waiting = evalRows.filter((r) => !r.result && r.scored === 3).length;
  const filters = [
    { id: "all", label: "ทั้งหมด" }, { id: "PA1", label: "ยังไม่ส่ง PA1" }, { id: "PA2", label: "ยังไม่ส่ง PA2" }, { id: "PA3", label: "ยังไม่ส่ง PA3" },
    { id: "committee", label: "กรรมการไม่ครบ" }, { id: "confirm", label: "รอยืนยันผล" },
  ];
  const cur = filters.some((x) => x.id === f) ? f! : "all";
  const pick = (r: (typeof rows)[number]) =>
    cur === "all" ? true : cur === "committee" ? r.evaluate && r.appointed < 3 : cur === "confirm" ? r.evaluate && !r.result && r.scored === 3 : !r.has.has(cur as Round);
  const list = rows.filter(pick);
  const pending = (cur === "PA1" || cur === "PA2" || cur === "PA3") ? list : [];

  return (
    <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Stat label="ผู้ต้องส่ง" value={n} sub={`ประเมินโดยโรงเรียน ${evalRows.length} คน`} tone="blue" />
        {ROUNDS.map((r) => <Stat key={r} label={`ส่ง ${r} แล้ว`} value={`${cnt(r)}/${n}`} sub={n - cnt(r) ? `ยังไม่ส่ง ${n - cnt(r)} คน` : "ครบทุกคน"} tone={cnt(r) === n ? "green" : "amber"} />)}
        <Stat label="ยืนยันผลแล้ว" value={`${evalRows.filter((r) => r.result).length}/${evalRows.length}`} sub={waiting ? `รอยืนยัน ${waiting} คน` : undefined} tone="green" />
      </div>
      <LinkTabs variant="filter" label="ตัวกรอง" tabs={filters.map((x) => ({ id: x.id, label: x.label, href: href({ t: "overview", f: x.id }) }))} current={cur} />
      {pending.length > 0 && (
        <Card className="bg-amber-50">
          <p className="mb-2 font-semibold text-amber-950">ยังไม่ส่ง {cur} ({pending.length}/{n} คน)</p>
          <ul className="flex flex-wrap gap-1.5">
            {pending.map((r) => <li key={r.staff_id} className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-amber-950">{fullName(r.person ?? null)}</li>)}
          </ul>
        </Card>
      )}
      <Card>
        {list.length ? (
          <ul className="divide-y divide-slate-100">
            {list.map((r) => (
              <li key={r.staff_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                <StaffAvatar person={r.person} size="md" />
                <div className="min-w-0 flex-1 basis-52">
                  <p className="font-semibold">{fullName(r.person ?? null)}</p>
                  <p className="text-xs text-muted">{[r.person?.position, r.person?.academic_rank].filter(Boolean).join(" ") || "-"}{r.evaluate ? "" : " · ประเมินโดยเขตพื้นที่"}</p>
                </div>
                <div className="flex gap-1" aria-label="การส่งงาน">
                  {ROUNDS.map((x) => (
                    <span key={x} title={`${x} ${r.has.has(x) ? "ส่งแล้ว" : "ยังไม่ส่ง"}`}
                      className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-bold ${r.has.has(x) ? "bg-green-100 text-green-900" : "bg-slate-100 text-slate-500"}`}>
                      {r.has.has(x) ? <CheckCircle size={14} weight="fill" aria-hidden /> : <Circle size={14} aria-hidden />}{x}
                    </span>
                  ))}
                </div>
                {r.evaluate ? (
                  <div className="flex min-w-[11rem] items-center justify-end gap-2">
                    {r.result ? <Badge tone={r.result.passed ? "green" : "red"}>{r.result.passed ? "ผ่าน" : "ไม่ผ่าน"} {fmt2(r.result.avg)}</Badge>
                      : r.appointed < 3 ? <Badge tone="amber">กรรมการ {r.appointed}/3</Badge>
                      : <Badge tone={r.scored === 3 ? "purple" : "blue"}>{r.scored === 3 ? "รอยืนยันผล" : `ประเมินแล้ว ${r.scored}/3`}</Badge>}
                    <Link href={`/pa/evaluate/${year}/${r.staff_id}`} className="inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-semibold text-navy-700 hover:bg-navy-50">แบบ PA2</Link>
                  </div>
                ) : <span className="text-xs text-muted">—</span>}
              </li>
            ))}
          </ul>
        ) : <p className="py-6 text-center text-sm text-muted">ไม่มีรายการตามตัวกรองนี้</p>}
      </Card>
    </>
  );
}

function Review({ subs, r, s, href, people }: { subs: SubRow[]; r?: string; s?: string; href: (x: Record<string, string>) => string; people: Map<string, Person> }) {
  const rounds = [{ id: "all", label: "ทุกรอบ" }, ...ROUNDS.map((x) => ({ id: x, label: x }))];
  const statuses = [{ id: "submitted", label: "รอตรวจ" }, { id: "all", label: "ทั้งหมด" }, { id: "acknowledged", label: "รับทราบแล้ว" }, { id: "returned", label: "ส่งกลับแก้ไข" }];
  const cr = rounds.some((x) => x.id === r) ? r! : "all";
  const cs = statuses.some((x) => x.id === s) ? s! : "submitted";
  const list = subs.filter((x) => (cr === "all" || x.round === cr) && (cs === "all" || x.status === cs));
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <LinkTabs variant="filter" label="สถานะ" tabs={statuses.map((x) => ({ id: x.id, label: `${x.label}${x.id === "submitted" ? ` (${subs.filter((y) => y.status === "submitted").length})` : ""}`, href: href({ t: "review", r: cr, s: x.id }) }))} current={cs} />
        <LinkTabs variant="filter" label="รอบ" tabs={rounds.map((x) => ({ id: x.id, label: x.label, href: href({ t: "review", r: x.id, s: cs }) }))} current={cr} />
      </div>
      <Card>
        <SubList role="admin"
          items={list.map((x) => ({ ...toItem(x, true), owner_sub: people.get(x.staff_id)?.position ?? undefined }))}
          empty={<EmptyState icon={<Tray size={40} className="text-green-500" />} title={cs === "submitted" ? "ไม่มีงานรอตรวจ" : "ไม่มีรายการ"}>
            {cs === "submitted" ? "เมื่อครูส่งงาน ระบบแจ้งเตือนบนมือถือ" : undefined}</EmptyState>} />
        <p className="mt-3 text-xs text-muted">สถานะ: {Object.values(SUB_STATUS).map((v) => v.label).join(" · ")} — รายการที่ส่งกลับไม่นับว่าส่งแล้ว</p>
      </Card>
    </>
  );
}

async function ImportHint({ sb, year }: { sb: SB; year: number }) {
  const { count } = await sb.from("pa_submissions").select("id", { count: "exact", head: true }).not("legacy_id", "is", null);
  if (count) return null;
  return (
    <p className="text-sm text-muted">
      มีข้อมูลในระบบ วPA เดิม (Google Sheets)? <Link className="font-semibold text-navy-700 underline" href={`/pa/import?y=${year}`}>นำเข้าจากระบบเดิม</Link>
    </p>
  );
}

