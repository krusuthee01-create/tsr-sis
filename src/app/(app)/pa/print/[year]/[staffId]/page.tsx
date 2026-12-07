import { getSettings } from "@/lib/supabase/server";
import { PrintButton } from "@/components/export-button";
import { formatThaiDate } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { expectedLevel, fmt2, PASS_SCORE, SLOT_LABELS } from "@/lib/pa";
import { fullName } from "../../../../work/data";
import { loadResult } from "../../../result-data";

export const metadata = { title: "แบบสรุปผลการประเมิน PA 3" };

/** แบบสรุปผลการประเมินผลการพัฒนางานตามข้อตกลง (แบบ PA 3) — A4 พิมพ์ / บันทึก PDF */
export default async function PrintPa3({ params }: { params: Promise<{ year: string; staffId: string }> }) {
  const { year: ys, staffId } = await params;
  const [settings, d] = await Promise.all([getSettings(), loadResult(ys, staffId)]);
  const { year, person, learningArea, result, rows } = d;
  const school = settings?.school_name ?? "โรงเรียน";
  const exp = expectedLevel(person.academic_rank, person.position);
  const cell = "border border-black px-2 py-1";
  const info: [string, string][] = [
    ["ชื่อ–สกุล", fullName(person)],
    ["ตำแหน่ง", [person.position, person.academic_rank].filter(Boolean).join(" ") || "ครู"],
    ["สถานศึกษา", school],
    ["กลุ่มสาระการเรียนรู้", learningArea || "-"],
    ["ระดับการปฏิบัติที่คาดหวัง", `${exp.level} (${exp.rank})`],
    ["รอบการประเมิน", `1 ตุลาคม ${year - 1} – 30 กันยายน ${year}`],
  ];

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">ขนาด A4 — เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์ได้</p>
        <PrintButton label="พิมพ์ / บันทึกเป็น PDF" />
      </div>
      <article className="bg-white p-4 text-[14px] leading-snug text-black shadow sm:p-[15mm] print:p-0 print:shadow-none">
        <header className="mb-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/icons/logo.png")} alt="" className="mx-auto mb-1 size-16" />
          <p className="text-right text-sm">แบบ PA 3</p>
          <h1 className="text-lg font-bold">แบบสรุปผลการประเมินผลการพัฒนางานตามข้อตกลง</h1>
          <p>สำหรับข้าราชการครูและบุคลากรทางการศึกษา ตำแหน่งครู · ปีงบประมาณ พ.ศ. {year}</p>
        </header>

        <p className="mb-1 font-bold">ส่วนที่ 1 ข้อมูลผู้รับการประเมิน</p>
        <table className="mb-4 w-full border-collapse">
          <tbody>
            {info.map(([k, v]) => (
              <tr key={k}><th className={`${cell} w-48 bg-slate-100 text-left font-semibold print:bg-transparent`}>{k}</th><td className={cell}>{v}</td></tr>
            ))}
          </tbody>
        </table>

        <p className="mb-1 font-bold">ส่วนที่ 2 ผลการประเมินของคณะกรรมการ</p>
        <div className="mb-2 overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[30rem] border-collapse text-center print:min-w-0">
            <thead>
              <tr className="bg-slate-100 print:bg-transparent">
                <th className={`${cell} text-left`}>กรรมการ</th>
                <th className={`${cell} w-24`}>ส่วนที่ 1<br /><span className="font-normal">(60)</span></th>
                <th className={`${cell} w-24`}>ส่วนที่ 2<br /><span className="font-normal">(40)</span></th>
                <th className={`${cell} w-24`}>รวม<br /><span className="font-normal">(100)</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.slot}>
                  <td className={`${cell} text-left`}>{SLOT_LABELS[r.slot]}<br /><span className="text-[13px]">{r.name || "-"}</span></td>
                  <td className={cell}>{r.score?.part1 ?? "–"}</td>
                  <td className={cell}>{fmt2(r.part2)}</td>
                  <td className={`${cell} font-bold`}>{fmt2(r.score?.total)}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className={`${cell} text-right`} colSpan={3}>คะแนนเฉลี่ย</td>
                <td className={cell}>{fmt2(result.avg)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {rows.some((r) => r.score?.legacy) && <p className="mb-2 text-[12px]">หมายเหตุ: “–” = ระบบเดิมบันทึกเฉพาะคะแนนรวม</p>}

        <p className="mb-1 font-bold">ส่วนที่ 3 สรุปผลการประเมิน</p>
        <p className="mb-1">เกณฑ์: ได้คะแนนจากกรรมการแต่ละคนไม่ต่ำกว่าร้อยละ {PASS_SCORE} และคะแนนเฉลี่ยไม่ต่ำกว่าร้อยละ {PASS_SCORE}</p>
        <div className="mb-6 flex flex-wrap gap-8 pl-4">
          <span><span className="mr-2 inline-block size-4 border border-black text-center align-middle text-[12px] leading-4">{result.passed ? "✓" : ""}</span>ผ่านเกณฑ์การประเมิน</span>
          <span><span className="mr-2 inline-block size-4 border border-black text-center align-middle text-[12px] leading-4">{result.passed ? "" : "✓"}</span>ไม่ผ่านเกณฑ์การประเมิน</span>
        </div>

        <div className="grid grid-cols-1 gap-y-8 sm:grid-cols-3 sm:gap-x-4 print:grid-cols-3 print:gap-x-4">
          {rows.map((r) => (
            <div key={r.slot} className="break-inside-avoid text-center">
              <p className="mb-6">ลงชื่อ ......................................</p>
              <p>( {r.name || "......................................"} )</p>
              <p className="text-[13px]">{r.position || " "}</p>
              <p className="text-[13px]">{SLOT_LABELS[r.slot]}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 break-inside-avoid">
          <p className="mb-6">ข้าพเจ้าได้รับทราบผลการประเมินแล้ว</p>
          <div className="ml-auto w-72 text-center">
            <p className="mb-6">ลงชื่อ ......................................</p>
            <p>( {fullName(person)} )</p>
            <p className="text-[13px]">ผู้รับการประเมิน</p>
            <p className="text-[13px]">วันที่ {result.acknowledged_at ? formatThaiDate(result.acknowledged_at.slice(0, 10), "long") : "........................................"}</p>
          </div>
        </div>
      </article>
    </div>
  );
}
