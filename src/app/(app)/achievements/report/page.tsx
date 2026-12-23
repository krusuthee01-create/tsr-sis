import { getSettings, supabaseServer } from "@/lib/supabase/server";
import { PrintButton } from "@/components/export-button";
import { LinkButton } from "@/components/ui";
import { formatThaiDate, todayISO } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { LEVELS, OWNER_GROUPS, levelMatrix, ownerGroups, resultText, weight, type AchPerson, type OwnerGroup } from "@/lib/achievements";
import { periodOf, verifiedIn, type AchRow } from "../data";

export const metadata = { title: "รายงานผลงาน" };

function academicYearToday(): number {
  const [y, m] = todayISO().split("-").map(Number);
  return y + 543 - (m < 5 ? 1 : 0);
}

/** รายงานผลงานนักเรียน ครู และสถานศึกษา (A4) — เฉพาะผลงานที่ยืนยันแล้ว เรียงระดับสูงก่อน */
export default async function AchievementReport({ searchParams }: { searchParams: Promise<{ y?: string; fy?: string }> }) {
  const sp = await searchParams;
  const [settings, sb] = await Promise.all([getSettings(), supabaseServer()]);
  const period = periodOf(sp, settings?.current_year ?? academicYearToday());
  const { rows, people } = await verifiedIn(sb, period);
  const matrix = levelMatrix(rows, people);
  const levelKeys = [...Object.keys(LEVELS).reverse(), "none"];
  const school = settings?.school_name ?? "โรงเรียน";
  const director = settings?.director_name ?? "";
  const cell = "border border-black px-1.5 py-1 align-top";
  const groups = (Object.keys(OWNER_GROUPS) as OwnerGroup[]).map((g) => ({
    g, rows: rows.filter((r) => ownerGroups(r, people.get(r.id) ?? []).includes(g)).sort((a, b) => weight(b) - weight(a) || a.award_date.localeCompare(b.award_date)),
  }));
  const list = (ps: AchPerson[], role: string) => ps.filter((p) => p.role === role).map((p) => (p.kind === "student" && p.class_label ? `${p.name} (${p.class_label})` : p.name));
  const back = period.kind === "fy" ? `/achievements/summary?fy=${period.value}` : `/achievements/summary?y=${period.value}`;
  const total = (g: OwnerGroup) => Object.values(matrix[g]).reduce((s, n) => s + n, 0);

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">ขนาด A4 — เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์ได้ · นับเฉพาะผลงานที่ยืนยันแล้ว</p>
        <div className="flex gap-2"><LinkButton href={back} variant="ghost">กลับ</LinkButton><PrintButton label="พิมพ์ / บันทึกเป็น PDF" /></div>
      </div>
      <article className="bg-white p-4 text-[14px] leading-relaxed text-black shadow sm:p-[15mm] print:p-0 print:shadow-none">
        <header className="mb-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/icons/logo.png")} alt="" className="mx-auto mb-1 size-16" />
          <h1 className="text-lg font-bold">รายงานผลงานนักเรียน ครู และสถานศึกษา</h1>
          <p className="font-semibold">{school} · {period.label}</p>
        </header>

        <h2 className="mb-1 font-bold">1. สรุปจำนวนผลงานตามระดับ</h2>
        <div className="table-wrap mb-4 print:overflow-visible">
        <table className="w-full border-collapse text-[13px]">
          <thead><tr><th className={cell}>กลุ่ม</th>{levelKeys.map((k) => <th key={k} className={cell}>{LEVELS[k]?.label ?? "ไม่ระบุ"}</th>)}<th className={cell}>รวม</th></tr></thead>
          <tbody>
            {(Object.keys(OWNER_GROUPS) as OwnerGroup[]).map((g) => (
              <tr key={g}><td className={`${cell} font-semibold`}>{OWNER_GROUPS[g]}</td>{levelKeys.map((k) => <td key={k} className={`${cell} text-center`}>{matrix[g][k] ?? 0}</td>)}<td className={`${cell} text-center font-bold`}>{total(g)}</td></tr>
            ))}
          </tbody>
        </table>
        </div>
        <p className="mb-4 text-[12px]">หมายเหตุ ผลงานหนึ่งรายการนับได้หลายกลุ่ม เช่น นักเรียนได้รับรางวัลในนามโรงเรียน นับทั้งกลุ่มนักเรียนและโรงเรียน</p>

        {groups.map((x, gi) => (
          <section key={x.g} className="mb-4">
            <h2 className="mb-1 font-bold">{gi + 2}. ผลงาน{OWNER_GROUPS[x.g]} ({x.rows.length} รายการ)</h2>
            {x.rows.length ? (
              <div className="table-wrap print:overflow-visible">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr>
                    <th className={`${cell} w-8`}>ที่</th><th className={cell}>ผลงาน / รายการ</th><th className={`${cell} w-28`}>ผลที่ได้ / ระดับ</th>
                    {x.g !== "school" && <th className={cell}>{x.g === "student" ? "ผู้ได้รับ / ครูผู้ฝึกสอน" : "ผู้ได้รับ"}</th>}
                    <th className={`${cell} w-24`}>วันที่</th>
                  </tr>
                </thead>
                <tbody>
                  {x.rows.map((r: AchRow, i) => {
                    const ps = people.get(r.id) ?? [];
                    const aw = list(ps.filter((p) => (x.g === "student" ? p.kind === "student" : x.g === "staff" ? p.kind !== "student" : true)), "awardee");
                    const co = x.g === "student" ? list(ps, "coach") : [];
                    return (
                      <tr key={r.id} className="break-inside-avoid">
                        <td className={`${cell} text-center`}>{i + 1}</td>
                        <td className={cell}>{r.title}{r.event_name ? <div className="text-[12px]">{r.event_name}</div> : null}{r.organizer ? <div className="text-[12px]">{r.organizer}</div> : null}</td>
                        <td className={cell}>{resultText(r.result, r.result_note) || "-"}{r.level ? <div className="text-[12px]">ระดับ{LEVELS[r.level]?.label}</div> : null}</td>
                        {x.g !== "school" && <td className={cell}>{aw.join(", ") || "-"}{co.length ? <div className="text-[12px]">ครูผู้ฝึกสอน: {co.join(", ")}</div> : null}</td>}
                        <td className={cell}>{formatThaiDate(r.award_date)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            ) : <p>- ไม่มี -</p>}
          </section>
        ))}

        <div className="mt-10 grid grid-cols-2 gap-6 text-center break-inside-avoid">
          <div><p>ลงชื่อ ..................................................</p><p>(..................................................)</p><p>ผู้รายงาน</p></div>
          <div><p>ลงชื่อ ..................................................</p><p>({director || ".................................................."})</p><p>ผู้อำนวยการ{school}</p></div>
        </div>
        <p className="mt-6 text-right text-[11px]">พิมพ์จากระบบสารสนเทศนักเรียน TSR-SIS เมื่อ {formatThaiDate(todayISO())}</p>
      </article>
    </div>
  );
}
