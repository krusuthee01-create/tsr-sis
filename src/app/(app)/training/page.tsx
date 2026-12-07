import Link from "next/link";
import { Certificate, Plus, Printer, Tray, UploadSimple } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState, LinkButton, LinkTabs, SectionTitle, Stat } from "@/components/ui";
import { todayISO } from "@/lib/thai-date";
import { WORK_STATUS, type WorkStatus } from "@/lib/work";
import { TRAINING_TYPES, TYPE_COLORS, fiscalYearOf, fmtHours } from "@/lib/training";
import { canReviewWork, canViewAllWork, fullName, type StaffName } from "../work/data";
import { ExportButton } from "../work/export-button";
import { withBase } from "@/lib/base-path";
import { SELECT, TrainingTable, num, type TrainingRow } from "./shared";
import { rangeOf, rangeLabel, termOptions, type TrainingRange } from "./range";

export const metadata = { title: "พัฒนาตนเอง" };

type SP = { t?: string; r?: string; k?: string; s?: string; q?: string };
export default async function TrainingPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  const reviewer = canReviewWork(profile);
  const viewer = canViewAllWork(profile);
  const importer = reviewer || Boolean(profile?.roles.includes("admin"));
  const tabIds = viewer ? (reviewer ? ["overview", "queue", "people", "mine"] : ["overview", "people", "mine"]) : ["mine"];
  const tab = tabIds.includes(sp.t ?? "") ? sp.t! : tabIds[0];
  const sb = await supabaseServer();

  // ปีงบประมาณที่มีข้อมูล + ปีปัจจุบัน
  const { data: fys } = await sb.from("work_submissions").select("fiscal_year").eq("kind", "training").neq("status", "draft").limit(10000);
  const currentFy = fiscalYearOf(todayISO());
  const years = [...new Set([currentFy, ...((fys ?? []) as { fiscal_year: number | null }[]).map((r) => r.fiscal_year).filter((y): y is number => Boolean(y))])].sort((a, b) => b - a);
  const range = rangeOf(sp.r, currentFy, tab === "mine");

  let q = sb.from("work_submissions").select(SELECT).eq("kind", "training").neq("status", "draft");
  // รอตรวจ: แสดงทุกปี (รายงานย้อนหลังต้องไม่ตกหล่น)
  if (tab !== "queue") q = range.kind === "fy" ? q.eq("fiscal_year", range.fy) : range.kind === "term" ? q.eq("year", range.year).eq("term", range.term) : q;
  if (tab === "mine") q = q.eq("staff_id", profile?.id ?? "");
  if (tab === "queue") q = q.eq("status", "pending");
  const { data } = await q.order("start_date", { ascending: false }).limit(5000);
  const all = (data ?? []) as unknown as TrainingRow[];

  const labels: Record<string, string> = { overview: "ภาพรวม", queue: "รอตรวจ", people: "สรุปรายบุคคล", mine: "รายงานของฉัน" };
  const keep = (extra: Record<string, string>) => `/training?${new URLSearchParams({ ...(sp.r ? { r: sp.r } : {}), ...extra })}`;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="พัฒนาตนเอง" module="training" help="training"
        subtitle={reviewer ? "รายงานการอบรม ประชุม ศึกษาดูงาน และ PLC ของครู — ตรวจ อนุมัติ และสรุปชั่วโมงรายปีงบประมาณ" : "บันทึกการอบรม ประชุม ศึกษาดูงาน และ PLC พิมพ์แบบรายงาน และสรุปชั่วโมงการพัฒนาตนเอง"}
        actions={
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/training/new" variant="secondary"><Plus size={20} weight="bold" /> บันทึกรายงาน</LinkButton>
            {profile?.id && <LinkButton href={`/training/person/${profile.id}?r=${range.key}`} variant="secondary"><Printer size={20} /> สรุปของฉัน</LinkButton>}
          </div>
        } />
      {tabIds.length > 1 && <LinkTabs tabs={tabIds.map((id) => ({ id, label: labels[id], href: keep({ t: id }) }))} current={tab} />}
      {tab !== "queue" && <RangeSelect years={years} range={range} tab={tab} />}

      {tab === "queue" ? (
        all.length ? <TrainingTable rows={all} showOwner /> : (
          <EmptyState icon={<Tray size={40} className="text-green-500" />} title="ไม่มีรายงานรอตรวจ">ตรวจครบแล้ว เมื่อครูส่งรายงานใหม่จะแจ้งเตือนบนมือถือ</EmptyState>
        )
      ) : tab === "people" ? (
        <People rows={all} range={range} sb={sb} />
      ) : (
        <Overview rows={all} sp={sp} range={range} mine={tab === "mine"} />
      )}
      {importer && tab === "overview" && (
        <p className="text-center text-sm text-muted">
          ย้ายข้อมูลจากระบบเดิม (ระบบรายงานการอบรมออนไลน์ และ e-Training): <Link href="/training/import" className="font-semibold text-navy-700 underline">นำเข้าข้อมูล</Link>
        </p>
      )}
    </div>
  );
}

function RangeSelect({ years, range, tab }: { years: number[]; range: TrainingRange; tab: string }) {
  return (
    <form className="flex flex-wrap items-end gap-2" action={withBase("/training")}>
      <input type="hidden" name="t" value={tab} />
      <label className="flex flex-col gap-1 text-sm font-semibold">ช่วงเวลา
        <select name="r" defaultValue={range.key} className="field-input min-w-56">
          {years.map((y) => <option key={y} value={`fy${y}`}>ปีงบประมาณ {y}</option>)}
          {termOptions(years).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          <option value="all">ทั้งหมดทุกปี</option>
        </select>
      </label>
      <button className="min-h-11 rounded-xl bg-navy-700 px-4 font-bold text-white">แสดง</button>
    </form>
  );
}

function Overview({ rows, sp, range, mine }: { rows: TrainingRow[]; sp: SP; range: TrainingRange; mine: boolean }) {
  const ok = rows.filter((r) => r.status === "approved");
  const hours = ok.reduce((s, r) => s + num(r.hours), 0);
  const byType = TRAINING_TYPES.map((t) => [t, rows.filter((r) => (r.media_type ?? "อื่นๆ") === t).length] as const).filter(([, n]) => n > 0);
  const maxType = Math.max(1, ...byType.map(([, n]) => n));
  const people = new Map<string, { name: string; h: number; n: number }>();
  for (const r of ok) { const e = people.get(r.staff_id) ?? { name: fullName(r.staff), h: 0, n: 0 }; e.h += num(r.hours); e.n++; people.set(r.staff_id, e); }
  const top = [...people.values()].sort((a, b) => b.h - a.h).slice(0, 5);

  let list = rows;
  if (sp.k) list = list.filter((r) => (r.media_type ?? "อื่นๆ") === sp.k);
  if (sp.s && sp.s in WORK_STATUS) list = list.filter((r) => r.status === sp.s);
  const qq = sp.q?.trim().toLowerCase();
  if (qq) list = list.filter((r) => `${fullName(r.staff)} ${r.title} ${r.details?.organizer ?? ""}`.toLowerCase().includes(qq));
  const exportRows: (string | number | null)[][] = [["วันที่เริ่ม", "วันที่สิ้นสุด", "ผู้รายงาน", "กลุ่มสาระ/ฝ่าย", "ประเภท", "หัวข้อ", "หน่วยงานที่จัด", "รูปแบบ", "สถานที่", "ชั่วโมง", "สถานะ"],
    ...list.map((r) => [r.start_date, r.end_date ?? r.start_date, fullName(r.staff), r.learning_area, r.media_type, r.title, r.details?.organizer ?? null, r.details?.format ?? null, r.details?.location ?? null, num(r.hours), WORK_STATUS[r.status].label])];

  return (
    <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Stat label="รายงานทั้งหมด" value={rows.length} tone="blue" />
        <Stat label="ชั่วโมงรวม (อนุมัติแล้ว)" value={fmtHours(hours)} tone="green" />
        <Stat label="อบรม" value={rows.filter((r) => r.media_type === "อบรม").length} tone="gray" />
        <Stat label="ประชุม" value={rows.filter((r) => r.media_type === "ประชุม").length} tone="gray" />
        <Stat label="รอตรวจ / ส่งคืนแก้ไข" value={`${rows.filter((r) => r.status === "pending").length} / ${rows.filter((r) => r.status === "returned").length}`} tone="amber" />
      </div>
      <div className={`grid gap-4 ${mine ? "" : "md:grid-cols-2"}`}>
        {!mine && (
          <Card>
            <SectionTitle>5 อันดับชั่วโมงพัฒนาตนเองสูงสุด</SectionTitle>
            {top.length ? (
              <ol className="flex flex-col gap-2">
                {top.map((t, i) => (
                  <li key={t.name} className="flex items-center gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-900">{i + 1}</span>
                    <span className="min-w-0 flex-1">{t.name} <span className="text-sm text-muted">({t.n} รายการ)</span></span>
                    <Badge tone="blue">{fmtHours(t.h)} ชม.</Badge>
                  </li>
                ))}
              </ol>
            ) : <p className="text-muted">ยังไม่มีรายงานที่อนุมัติใน{rangeLabel(range)}</p>}
          </Card>
        )}
        <Card>
          <SectionTitle>สัดส่วนประเภทกิจกรรม</SectionTitle>
          {byType.length ? (
            <ul className="flex flex-col gap-2">
              {byType.map(([t, n]) => (
                <li key={t} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-2 text-sm">
                  <span className="flex items-center gap-2"><span className="size-3 shrink-0 rounded-full" style={{ background: TYPE_COLORS[t] }} aria-hidden />{t}</span>
                  <span className="h-3 rounded-full bg-slate-100"><span className="block h-3 rounded-full" style={{ width: `${(n / maxType) * 100}%`, background: TYPE_COLORS[t] }} /></span>
                  <span className="w-14 text-right font-bold">{n} <span className="font-normal text-muted">({Math.round((n / rows.length) * 100)}%)</span></span>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">ยังไม่มีข้อมูล</p>}
        </Card>
      </div>

      <Card>
        <form className="grid grid-cols-2 gap-2 md:grid-cols-4" action={withBase("/training")}>
          <input type="hidden" name="t" value={mine ? "mine" : "overview"} /><input type="hidden" name="r" value={range.key} />
          <select name="k" defaultValue={sp.k ?? ""} className="field-input" aria-label="ประเภทกิจกรรม"><option value="">ทุกประเภท</option>{TRAINING_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          <select name="s" defaultValue={sp.s ?? ""} className="field-input" aria-label="สถานะ"><option value="">ทุกสถานะ</option>{(["pending", "approved", "returned"] as WorkStatus[]).map((s) => <option key={s} value={s}>{WORK_STATUS[s].label}</option>)}</select>
          <input name="q" defaultValue={sp.q ?? ""} placeholder={mine ? "หัวข้อ / หน่วยงาน" : "ชื่อครู / หัวข้อ / หน่วยงาน"} className="field-input col-span-2" aria-label="ค้นหา" />
          <div className="col-span-2 flex flex-wrap items-center gap-2 md:col-span-4">
            <button className="min-h-11 rounded-xl bg-navy-700 px-4 font-bold text-white">ค้นหา</button>
            <span className="text-sm text-muted">พบ {list.length} รายการ · {fmtHours(list.reduce((s, r) => s + num(r.hours), 0))} ชั่วโมง</span>
            <span className="ml-auto"><ExportButton filename={`รายงานพัฒนาตนเอง-${rangeLabel(range)}`} sheet="รายงานพัฒนาตนเอง" rows={exportRows} widths={[12, 12, 26, 22, 12, 50, 26, 10, 26, 8, 14]} /></span>
          </div>
        </form>
      </Card>
      {list.length ? <TrainingTable rows={list} showOwner={!mine} /> : (
        <EmptyState icon={<Certificate size={40} className="text-cyan-500" />} title={`ยังไม่มีรายงานใน${rangeLabel(range)}`}
          action={<LinkButton href="/training/new"><Plus size={20} weight="bold" /> บันทึกรายงาน</LinkButton>}>
          กด &quot;บันทึกรายงาน&quot; หลังไปอบรม ประชุม หรือศึกษาดูงาน ผู้อำนวยการจะได้รับแจ้งเตือนทันที
        </EmptyState>
      )}
    </>
  );
}

async function People({ rows, range, sb }: { rows: TrainingRow[]; range: TrainingRange; sb: Awaited<ReturnType<typeof supabaseServer>> }) {
  const { data: staff } = await sb.from("staff").select("id, prefix, first_name, last_name, position, learning_area, saraban_role").eq("active", true).eq("approved", true);
  const m = new Map<string, { id: string; name: string; position: string; n: number; h: number; ok: number; okH: number }>();
  for (const s of (staff ?? []) as (StaffName & { id: string; position: string | null; learning_area: string | null; saraban_role: string })[]) {
    if (!s.learning_area && s.saraban_role !== "director") continue;
    m.set(s.id, { id: s.id, name: fullName(s), position: s.position ?? "", n: 0, h: 0, ok: 0, okH: 0 });
  }
  for (const r of rows) {
    if (r.status === "returned") continue;
    const e = m.get(r.staff_id) ?? { id: r.staff_id, name: fullName(r.staff), position: r.staff?.position ?? "", n: 0, h: 0, ok: 0, okH: 0 };
    e.n++; e.h += num(r.hours);
    if (r.status === "approved") { e.ok++; e.okH += num(r.hours); }
    m.set(r.staff_id, e);
  }
  const list = [...m.values()].sort((a, b) => b.okH - a.okH || a.name.localeCompare(b.name, "th"));
  const none = list.filter((p) => !p.n).length;
  const exportRows: (string | number | null)[][] = [["ที่", "ชื่อ-สกุล", "ตำแหน่ง", "จำนวนรายการ", "ชั่วโมงรวม", "อนุมัติแล้ว (รายการ)", "อนุมัติแล้ว (ชั่วโมง)"],
    ...list.map((p, i) => [i + 1, p.name, p.position, p.n, p.h, p.ok, p.okH])];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">{rangeLabel(range)} · ครู {list.length} คน{none ? ` · ยังไม่มีรายงาน ${none} คน` : ""} (ไม่นับรายงานที่ส่งคืนแก้ไข)</p>
        <span className="ml-auto"><ExportButton filename={`สรุปพัฒนาตนเองรายบุคคล-${rangeLabel(range)}`} sheet="สรุปรายบุคคล" rows={exportRows} widths={[5, 28, 22, 12, 12, 16, 16]} /></span>
      </div>
      <div className="table-wrap" tabIndex={0} role="region" aria-label="ตารางสรุปรายบุคคล (เลื่อนซ้าย-ขวาได้)">
        <table className="data-table">
          <thead><tr><th>ชื่อ-สกุล</th><th className="text-right">รายการ</th><th className="text-right">ชม. รวม</th><th className="text-right">อนุมัติแล้ว (ชม.)</th><th></th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} className={p.n ? "" : "text-muted"}>
                <td>{p.name}{p.position && <div className="text-sm text-muted">{p.position}</div>}</td>
                <td className="text-right">{p.n}</td>
                <td className="text-right">{fmtHours(p.h)}</td>
                <td className="text-right font-bold">{fmtHours(p.okH)}</td>
                <td><Link href={`/training/person/${p.id}?r=${range.key}`} className="inline-flex min-h-10 items-center gap-1 whitespace-nowrap font-semibold text-navy-700 hover:underline"><Printer size={18} /> สรุป</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className="flex items-center gap-2 text-sm text-muted"><UploadSimple size={18} /> ยังไม่มีรายงานในช่วงนี้</p>}
    </>
  );
}
