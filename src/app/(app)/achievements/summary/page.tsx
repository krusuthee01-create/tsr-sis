import Link from "next/link";
import { MagnifyingGlass, Printer } from "@phosphor-icons/react/dist/ssr";
import { getSettings, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { ExportButton } from "@/components/export-button";
import { Button, Card, LinkButton, LinkTabs, SectionTitle, Stat } from "@/components/ui";
import { formatThaiDate, THAI_MONTHS_SHORT, todayISO } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { CATEGORIES, LEVELS, OWNER_GROUPS, PERSON_ROLES, SAR_ORDER, SAR_STANDARDS, headline, levelMatrix, peopleCounts, resultText, type OwnerGroup } from "@/lib/achievements";
import { canReview, periodOf, verifiedIn } from "../data";

export const metadata = { title: "สรุปผลงาน" };

function academicYearToday(): number {
  const [y, m] = todayISO().split("-").map(Number);
  return y + 543 - (m < 5 ? 1 : 0);
}

/** สรุปผลงาน (เฉพาะที่ยืนยันแล้ว): สถิติ ตารางกลุ่ม × ระดับ กราฟ ครูผู้ฝึกสอน หลักฐาน SAR ส่งออก Excel */
export default async function AchievementSummaryPage({ searchParams }: { searchParams: Promise<{ y?: string; fy?: string }> }) {
  const sp = await searchParams;
  const [settings, sb] = await Promise.all([getSettings(), supabaseServer()]);
  const current = settings?.current_year ?? academicYearToday();
  const period = periodOf(sp, current);
  const [{ rows, people }, reviewer, { data: ys }] = await Promise.all([
    verifiedIn(sb, period), canReview(sb), sb.from("achievements").select("year, fiscal_year").eq("status", "verified").limit(5000),
  ]);
  const years = [...new Set([current, ...((ys ?? []) as { year: number }[]).map((r) => r.year)])].sort((a, b) => b - a);
  const fys = [...new Set([current + 1, ...((ys ?? []) as { fiscal_year: number }[]).map((r) => r.fiscal_year)])].sort((a, b) => b - a);

  const matrix = levelMatrix(rows, people);
  const counts = peopleCounts(rows, people);
  const levelKeys = [...Object.keys(LEVELS).reverse(), "none"];
  const groupTotal = (g: OwnerGroup) => Object.values(matrix[g]).reduce((s, n) => s + n, 0);
  const nationalUp = rows.filter((r) => (LEVELS[r.level ?? ""]?.rank ?? 0) >= 6).length;
  const byCat = Object.entries(CATEGORIES).map(([k, c]) => ({ k: c.label, v: rows.filter((r) => r.category === k).length, color: "#B45309" })).filter((d) => d.v).sort((a, b) => b.v - a.v);
  const monthMap = new Map<string, number>();
  for (const r of rows) monthMap.set(r.award_date.slice(0, 7), (monthMap.get(r.award_date.slice(0, 7)) ?? 0) + 1);
  const byMonth = [...monthMap].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => ({ k: `${THAI_MONTHS_SHORT[Number(k.slice(5, 7)) - 1]} ${String(Number(k.slice(0, 4)) + 543).slice(2)}`, v, color: "#0369A1" }));
  const gradeMap = new Map<string, Set<string>>();
  for (const r of rows) for (const p of people.get(r.id) ?? []) {
    if (p.kind !== "student" || p.role !== "awardee" || !p.student_id) continue;
    const g = (p.class_label ?? "ไม่ระบุ").split("/")[0];
    gradeMap.set(g, (gradeMap.get(g) ?? new Set()).add(p.student_id));
  }
  const byGrade = [...gradeMap].sort((a, b) => a[0].localeCompare(b[0], "th")).map(([k, s]) => ({ k, v: s.size, color: "#7C3AED" }));
  const sar = SAR_ORDER.map((k) => ({ k, rows: rows.filter((r) => r.sar_standards.includes(k)) }));
  const names = (id: string, role: string) => (people.get(id) ?? []).filter((p) => p.role === role).map((p) => p.kind === "student" && p.class_label ? `${p.name} (${p.class_label})` : p.name).join(", ");
  const periodQ = period.kind === "fy" ? `fy=${period.value}` : `y=${period.value}`;
  const sel = "min-h-11 rounded-xl border border-line bg-white px-3 text-base font-normal";
  const tabs = [
    { id: "all", label: "ผลงานโรงเรียน (ยืนยันแล้ว)", href: "/achievements" },
    { id: "mine", label: "ของฉัน", href: "/achievements?t=mine" },
    ...(reviewer ? [{ id: "queue", label: "รอตรวจสอบ", href: "/achievements?t=queue" }] : []),
    { id: "summary", label: "สรุป / รายงาน", href: "/achievements/summary" },
  ];

  const excel = [
    { name: "ผลงานทั้งหมด", widths: [6, 14, 40, 22, 18, 18, 30, 40, 30, 10, 20],
      rows: [["ที่", "วันที่", "ชื่อผลงาน", "ประเภท", "ระดับ", "ผลที่ได้", "ผู้จัด / ผู้มอบ", "ผู้ได้รับ", "ครูผู้ฝึกสอน", "ผลงานโรงเรียน", "มาตรฐาน SAR"],
        ...rows.map((r, i) => [i + 1, formatThaiDate(r.award_date), r.title, CATEGORIES[r.category]?.label ?? "", r.level ? LEVELS[r.level]?.label ?? "" : "",
          resultText(r.result, r.result_note), r.organizer ?? "", names(r.id, "awardee"), names(r.id, "coach"), r.for_school ? "ใช่" : "", [...r.sar_standards].sort().join(", ")])] },
    { name: "รายบุคคล", widths: [6, 30, 12, 18, 40, 18, 18, 14],
      rows: [["ที่", "ชื่อ", "ชั้น", "บทบาท", "ชื่อผลงาน", "ระดับ", "ผลที่ได้", "วันที่"],
        ...rows.flatMap((r) => (people.get(r.id) ?? []).map((p) => [p, r] as const))
          .map(([p, r], i) => [i + 1, p.name, p.class_label ?? "", PERSON_ROLES[p.role] ?? "", r.title, r.level ? LEVELS[r.level]?.label ?? "" : "", resultText(r.result, r.result_note), formatThaiDate(r.award_date)])] },
    { name: "สรุปตามระดับ", widths: [22, ...levelKeys.map(() => 12), 10],
      rows: [["กลุ่ม", ...levelKeys.map((k) => LEVELS[k]?.label ?? "ไม่ระบุ"), "รวม"],
        ...(Object.keys(OWNER_GROUPS) as OwnerGroup[]).map((g) => [OWNER_GROUPS[g], ...levelKeys.map((k) => matrix[g][k] ?? 0), groupTotal(g)])] },
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="สรุปผลงาน" module="achievements" back="/achievements" help="achievements"
        subtitle={`${period.label} · นับเฉพาะผลงานที่ยืนยันแล้ว`}
        actions={<div className="flex flex-wrap gap-2">
          <LinkButton href={`/achievements/report?${periodQ}`} variant="secondary"><Printer size={20} /> รายงาน A4</LinkButton>
          <ExportButton filename={`ผลงาน-${period.label.replace(/\s/g, "-")}.xlsx`} sheets={excel} />
        </div>} />
      <LinkTabs tabs={tabs} current="summary" />

      <form action={withBase("/achievements/summary")} className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">ปีการศึกษา
          <select name="y" defaultValue={period.kind === "year" ? period.value : ""} className={sel}>
            <option value="">—</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <span className="pb-3 text-sm text-muted">หรือ</span>
        <label className="flex flex-col gap-1 text-sm font-semibold">ปีงบประมาณ
          <select name="fy" defaultValue={period.kind === "fy" ? period.value : ""} className={sel}>
            <option value="">—</option>{fys.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <Button type="submit" variant="secondary"><MagnifyingGlass size={20} /> แสดง</Button>
      </form>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="ผลงานทั้งหมด" value={rows.length} sub={period.label} tone="amber" />
        <Stat label="นักเรียนที่ได้รับรางวัล" value={`${counts.students} คน`} sub={`${groupTotal("student")} ผลงาน`} tone="blue" />
        <Stat label="ครูและบุคลากร" value={`${counts.staff} คน`} sub={`${groupTotal("staff")} ผลงาน · ฝึกสอน ${counts.coaches.length} คน`} tone="green" />
        <Stat label="ระดับชาติขึ้นไป" value={nationalUp} sub={`ผลงานโรงเรียน ${groupTotal("school")}`} tone="orange" />
      </div>

      <Card className="flex flex-col gap-2">
        <SectionTitle>จำนวนผลงานตามกลุ่มและระดับ</SectionTitle>
        <p className="text-sm text-muted">ผลงานหนึ่งรายการนับได้หลายกลุ่ม เช่น นักเรียนได้รางวัลในนามโรงเรียน นับทั้งนักเรียนและโรงเรียน</p>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="ตารางจำนวนผลงาน (เลื่อนซ้าย-ขวาได้)">
          <table className="data-table min-w-[40rem]">
            <thead><tr><th>กลุ่ม</th>{levelKeys.map((k) => <th key={k} className="text-right">{LEVELS[k]?.label ?? "ไม่ระบุ"}</th>)}<th className="text-right">รวม</th></tr></thead>
            <tbody>
              {(Object.keys(OWNER_GROUPS) as OwnerGroup[]).map((g) => (
                <tr key={g}><td className="font-semibold">{OWNER_GROUPS[g]}</td>
                  {levelKeys.map((k) => <td key={k} className="text-right">{matrix[g][k] ?? 0}</td>)}
                  <td className="text-right font-bold">{groupTotal(g)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Bars title="ตามประเภทผลงาน" data={byCat} />
        <Bars title="รายเดือน" data={byMonth} />
        <Bars title="นักเรียนที่ได้รับรางวัล ตามระดับชั้น (คน)" data={byGrade} />
        <Bars title="ครูผู้ฝึกสอน (จำนวนผลงานนักเรียน)" data={counts.coaches.slice(0, 15).map((c) => ({ k: c.name, v: c.n, color: "#047857" }))} />
      </div>

      <Card className="flex flex-col gap-3">
        <SectionTitle>หลักฐานตามมาตรฐานการศึกษา (SAR)</SectionTitle>
        <p className="text-sm text-muted">ผลงานที่ผู้บันทึกเลือกว่าเป็นหลักฐานของแต่ละมาตรฐาน — ใช้อ้างอิงในรายงานการประเมินตนเองประจำปี</p>
        {sar.map((s) => (
          <details key={s.k} className="rounded-xl border border-line" open={s.rows.length > 0 && s.rows.length <= 8}>
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 font-semibold">{SAR_STANDARDS[s.k]} <span className="text-muted">{s.rows.length} รายการ</span></summary>
            {s.rows.length > 0 && (
              <ol className="flex flex-col divide-y divide-line px-3 pb-2">
                {s.rows.map((r) => (
                  <li key={r.id} className="py-1.5"><Link href={`/achievements/${r.id}`} className="font-medium text-navy-700 hover:underline">{r.title}</Link>
                    <span className="text-sm text-muted"> · {[headline(r), formatThaiDate(r.award_date)].filter(Boolean).join(" · ")}</span></li>
                ))}
              </ol>
            )}
          </details>
        ))}
        {!rows.some((r) => r.sar_standards.length) && <p className="text-muted">ยังไม่มีผลงานที่ระบุมาตรฐาน — เลือกได้ในฟอร์มบันทึกผลงาน หัวข้อ “ใช้เป็นหลักฐานมาตรฐานการศึกษา (SAR)”</p>}
      </Card>
      <p className="text-sm text-muted">ผลงานที่ยังไม่นับ: <Link href="/achievements?t=mine" className="font-semibold text-navy-700 underline">ดูผลงานของฉันที่รอตรวจสอบ</Link>{reviewer && <> · <Link href="/achievements?t=queue" className="font-semibold text-navy-700 underline">ผลงานรอตรวจสอบทั้งหมด</Link></>}</p>
    </div>
  );
}

function Bars({ title, data }: { title: string; data: { k: string; v: number; color: string }[] }) {
  const max = Math.max(1, ...data.map((d) => d.v));
  return (
    <Card>
      <SectionTitle>{title}</SectionTitle>
      {data.length ? (
        <ul className="flex flex-col gap-2">
          {data.map((d) => (
            <li key={d.k} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-2 text-sm">
              <span className="truncate" title={d.k}>{d.k}</span>
              <span className="h-3 rounded-full bg-slate-100"><span className="block h-3 rounded-full" style={{ width: `${(d.v / max) * 100}%`, background: d.color }} /></span>
              <span className="w-8 text-right font-bold">{d.v}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-muted">ยังไม่มีข้อมูล</p>}
    </Card>
  );
}
