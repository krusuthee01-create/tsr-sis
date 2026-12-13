import { notFound } from "next/navigation";
import { getSettings, supabaseServer } from "@/lib/supabase/server";
import { PrintButton } from "@/components/export-button";
import { withBase } from "@/lib/base-path";
import { fullName } from "@/lib/domain";
import { baht, pctText, roundLabel, thaiLongDate } from "@/lib/salary";
import { canManage, RESULT_COLS, ROUND_COLS, toResult, type ResultRow, type RoundRow } from "../../data";

export const metadata = { title: "หนังสือแจ้งผลการเลื่อนเงินเดือน" };

type Person = { id: string; prefix: string | null; first_name: string; last_name: string | null };

/** หนังสือแจ้งผลรายบุคคล A4 · ผู้จัดทำพิมพ์ได้ทุกคน (หรือ ?s=) · ครูพิมพ์ได้เฉพาะของตนเอง (RLS กรองให้) */
export default async function SalaryLetters({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ s?: string }> }) {
  const { id } = await params;
  const { s } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [sb, settings] = await Promise.all([supabaseServer(), getSettings()]);
  const { data: round } = await sb.from("salary_rounds").select(ROUND_COLS).eq("id", id).maybeSingle();
  if (!round) notFound();
  const r = round as RoundRow;
  const manager = await canManage(sb);
  let q = sb.from("salary_results").select(RESULT_COLS).eq("round_id", id);
  if (s && /^[0-9a-f-]{36}$/i.test(s)) q = q.eq("staff_id", s);
  const [{ data: res }, { data: acks }] = await Promise.all([q, sb.from("salary_acks").select("staff_id, acknowledged_at").eq("round_id", id)]);
  const rows = ((res ?? []) as Record<string, unknown>[]).map(toResult);
  if (!rows.length) notFound();
  const { data: people } = await sb.from("staff").select("id, prefix, first_name, last_name").in("id", rows.map((x) => x.staff_id));
  const names = new Map(((people ?? []) as Person[]).map((p) => [p.id, fullName(p)]));
  const ackMap = new Map(((acks ?? []) as { staff_id: string; acknowledged_at: string }[]).map((a) => [a.staff_id, a.acknowledged_at]));
  rows.sort((a, b) => (names.get(a.staff_id) ?? "").localeCompare(names.get(b.staff_id) ?? "", "th"));
  const school = settings?.school_name ?? "โรงเรียน";
  const director = settings?.director_name ?? "";
  const cell = "border border-black px-2 py-1";

  const letter = (x: ResultRow) => {
    const name = names.get(x.staff_id) ?? "";
    const ack = ackMap.get(x.staff_id);
    const table: [string, string][] = [
      ["ตำแหน่ง / วิทยฐานะ", [x.position, x.academic_rank].filter((v) => v && v !== "-").join(" ") || "-"],
      ["อันดับ", x.rank ?? "-"],
      ["เงินเดือนเดิม", `${baht(x.old_salary)} บาท`],
      ...(x.base_salary != null ? [["ฐานในการคำนวณ", `${baht(x.base_salary)} บาท`] as [string, string]] : []),
      ["ร้อยละที่ได้เลื่อน", pctText(x.percent)],
      ["จำนวนเงินที่ได้เลื่อน", `${baht(x.inc_amount)} บาท`],
      ["เงินเดือนใหม่", `${baht(x.new_salary)} บาท`],
      ...(x.special_pay > 0 ? [["ค่าตอบแทนพิเศษ", `${baht(x.special_pay)} บาท`] as [string, string]] : []),
      ["ผลการประเมิน", `${x.result}${x.score != null ? ` (${baht(x.score, 2)} คะแนน)` : ""}`],
    ];
    return (
      <article key={x.staff_id} className="mb-6 break-after-page bg-white p-4 text-[15px] leading-relaxed text-black shadow last:break-after-auto sm:p-[15mm] print:mb-0 print:p-0 print:shadow-none">
        <header className="mb-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/icons/logo.png")} alt="" className="mx-auto mb-1 size-16" />
          <h1 className="text-lg font-bold">หนังสือแจ้งผลการเลื่อนเงินเดือน</h1>
          <p>{school}</p>
        </header>
        <p className="mb-1"><b>เรื่อง</b> แจ้งผลการเลื่อนเงินเดือน {roundLabel(r.fiscal_year, r.round)}</p>
        <p className="mb-3"><b>เรียน</b> {name}</p>
        <p className="mb-3 indent-12">
          {r.order_no
            ? <>ตามคำสั่ง{school} ที่ {r.order_no}{r.order_date ? ` ลงวันที่ ${thaiLongDate(r.order_date)}` : ""} </>
            : <>ตามที่{school}ได้พิจารณาเลื่อนเงินเดือนข้าราชการครู </>}
          ท่านได้รับการเลื่อนเงินเดือน ตั้งแต่วันที่ {thaiLongDate(r.effective_date)} รายละเอียดดังนี้
        </p>
        <table className="mb-3 w-full border-collapse">
          <tbody>
            {table.map(([k, v]) => (
              <tr key={k}><th className={`${cell} w-56 text-left font-semibold`}>{k}</th><td className={`${cell} tabular-nums`}>{v}</td></tr>
            ))}
          </tbody>
        </table>
        {x.note && <p className="mb-2">หมายเหตุ: {x.note}</p>}
        {r.note && <p className="mb-2">{r.note}</p>}
        <p className="mb-8 indent-12">จึงเรียนมาเพื่อโปรดทราบ</p>
        <div className="ml-auto w-72 text-center">
          <p className="mb-6">ลงชื่อ ......................................</p>
          <p>( {director || "......................................"} )</p>
          <p>ผู้อำนวยการ{school}</p>
        </div>
        <div className="mt-8 break-inside-avoid border-t border-dashed border-black pt-4">
          <p className="mb-6">ข้าพเจ้าได้รับทราบผลการเลื่อนเงินเดือนแล้ว</p>
          <div className="ml-auto w-72 text-center">
            <p className="mb-6">ลงชื่อ ......................................</p>
            <p>( {name} )</p>
            <p className="text-[13px]">วันที่ {ack ? `${thaiLongDate(ack.slice(0, 10))} (รับทราบในระบบ)` : "........................................"}</p>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{rows.length > 1 ? `${rows.length} ฉบับ คนละหน้า` : "ขนาด A4"} — เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์ได้{manager && rows.length > 1 ? " · เอกสารมีตัวเลขเงินเดือนของทุกคน เก็บรักษาให้ดี" : ""}</p>
        <PrintButton label="พิมพ์ / บันทึกเป็น PDF" />
      </div>
      {rows.map(letter)}
    </div>
  );
}
