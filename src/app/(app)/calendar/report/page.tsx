import { getSettings, supabaseServer } from "@/lib/supabase/server";
import { ExportButton, PrintButton } from "@/components/export-button";
import { PageHeader } from "@/components/page-header";
import { ThaiDateInput } from "@/components/thai-date-input";
import { formatThaiDate, monthRange, todayISO } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { EVENT_KIND } from "@/lib/tasks";
import { fullName } from "@/lib/domain";

export const metadata = { title: "รายงานตารางปฏิบัติราชการ" };

type Row = {
  id: string; title: string; kind: string; starts_on: string; ends_on: string; start_time: string | null; end_time: string | null; place: string | null;
  owner_name: string | null; urgent: boolean; book_no: string | null; invited: number; present: number; leave: number; official: number;
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = Object.entries(EVENT_KIND).filter(([k]) => k !== "holiday" && k !== "deadline");

/** รายงานสรุปตารางงาน/นัดหมายตามช่วงวันที่ หมวด และบุคคล — พิมพ์ A4 · Excel */
export default async function ScheduleReport({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; kind?: string; staff?: string }> }) {
  const sp = await searchParams;
  const today = todayISO();
  const def = monthRange(Number(today.slice(0, 4)), Number(today.slice(5, 7)));
  const from = DATE.test(sp.from ?? "") ? sp.from! : def.from;
  const to = DATE.test(sp.to ?? "") && sp.to! >= from ? sp.to! : def.to;
  const kind = EVENT_KIND[sp.kind ?? ""] ? sp.kind! : "";
  const staffId = /^[0-9a-f-]{36}$/i.test(sp.staff ?? "") ? sp.staff! : "";
  const [sb, settings] = await Promise.all([supabaseServer(), getSettings()]);
  const [{ data }, { data: staff }] = await Promise.all([
    sb.rpc("event_report", { p_from: from, p_to: to, p_kind: kind || null, p_staff: staffId || null }),
    sb.from("staff").select("id, prefix, first_name, last_name").eq("active", true).eq("approved", true).order("first_name"),
  ]);
  const rows = (data ?? []) as Row[];
  const staffOpts = (staff ?? []).map((s) => ({ id: s.id as string, name: fullName(s as { prefix: string | null; first_name: string; last_name: string }) }));
  const who = staffOpts.find((s) => s.id === staffId)?.name;
  const scope = `${formatThaiDate(from, "long")} – ${formatThaiDate(to, "long")}${kind ? ` · ${EVENT_KIND[kind].label}` : ""}${who ? ` · ${who}` : ""}`;
  const byKind = KINDS.map(([k, v]) => ({ k, label: v.label, n: rows.filter((r) => r.kind === k).length })).filter((x) => x.n);
  const school = settings?.school_name ?? "โรงเรียน";
  const cell = "border border-slate-400 px-2 py-1 align-top";
  const dateOf = (r: Row) => `${formatThaiDate(r.starts_on)}${r.ends_on !== r.starts_on ? ` – ${formatThaiDate(r.ends_on)}` : ""}`;
  const timeOf = (r: Row) => (r.start_time ? `${r.start_time.slice(0, 5)}${r.end_time ? `–${r.end_time.slice(0, 5)}` : ""}` : "");

  const sheets = [{
    name: "ตารางปฏิบัติราชการ", widths: [5, 22, 12, 12, 44, 24, 26, 12, 8, 8, 8, 10],
    rows: [[`รายงานตารางปฏิบัติราชการ ${school}`], [scope], [],
      ["ที่", "วันที่", "เวลา", "ประเภท", "เรื่อง", "สถานที่", "ผู้รับผิดชอบ", "เลขรับหนังสือ", "ผู้เกี่ยวข้อง", "มา", "ลา", "ไปราชการ"],
      ...rows.map((r, i) => [i + 1, dateOf(r), timeOf(r), EVENT_KIND[r.kind]?.label ?? r.kind, `${r.urgent ? "[ด่วน] " : ""}${r.title}`, r.place, r.owner_name, r.book_no,
        r.invited, r.present || null, r.leave || null, r.official || null]),
      [], ["สรุปตามประเภท"], ...byKind.map((x) => [x.label, x.n]), ["รวม", rows.length]],
  }];

  return (
    <div className="mx-auto flex max-w-[297mm] flex-col gap-3">
      <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
      <div className="no-print flex flex-col gap-3">
        <PageHeader title="รายงานตารางปฏิบัติราชการ" module="calendar" back={`/calendar?m=${from.slice(0, 7)}`} help="calendar"
          subtitle="เลือกช่วงวันที่ ประเภท หรือบุคคล · พิมพ์ A4 แนวนอน / บันทึก PDF · ส่งออก Excel" />
        <form className="flex flex-wrap items-end gap-2" action={withBase("/calendar/report")}>
          <div className="flex flex-col gap-1 text-sm font-semibold"><label htmlFor="r-from">ตั้งแต่</label><ThaiDateInput id="r-from" name="from" defaultValue={from} /></div>
          <div className="flex flex-col gap-1 text-sm font-semibold"><label htmlFor="r-to">ถึง</label><ThaiDateInput id="r-to" name="to" defaultValue={to} /></div>
          <label className="flex flex-col gap-1 text-sm font-semibold">ประเภท
            <select name="kind" defaultValue={kind} className="field-input w-auto">
              <option value="">ทั้งหมด</option>
              {KINDS.map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">บุคคล
            <select name="staff" defaultValue={staffId} className="field-input w-auto max-w-64">
              <option value="">ทุกคน</option>
              {staffOpts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <button type="submit" className="min-h-[2.875rem] rounded-xl border-[1.5px] border-slate-300 bg-white px-4 font-semibold">แสดง</button>
          <div className="ml-auto flex flex-wrap gap-2">
            <ExportButton filename={`ตารางปฏิบัติราชการ-${from}-${to}`} sheets={sheets} />
            <PrintButton label="พิมพ์ / PDF" />
          </div>
        </form>
      </div>

      <article className="bg-white p-4 text-[13px] leading-snug text-black shadow sm:p-[12mm] print:p-0 print:shadow-none">
        <header className="mb-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBase("/icons/logo.png")} alt="" className="mx-auto mb-1 size-14" />
          <h1 className="text-lg font-bold">รายงานตารางปฏิบัติราชการ</h1>
          <p>{school} · {scope}</p>
        </header>
        {rows.length === 0 ? <p className="py-8 text-center">ไม่มีรายการในช่วงที่เลือก</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse">
              <thead className="bg-slate-100">
                <tr>{["ที่", "วันที่", "เวลา", "ประเภท", "เรื่อง", "สถานที่", "ผู้รับผิดชอบ", "เช็กชื่อ (มา/ทั้งหมด)"].map((h) => <th key={h} className={`${cell} font-semibold`}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className="break-inside-avoid">
                    <td className={`${cell} text-center`}>{i + 1}</td>
                    <td className={`${cell} whitespace-nowrap`}>{dateOf(r)}</td>
                    <td className={`${cell} whitespace-nowrap`}>{timeOf(r)}</td>
                    <td className={cell}>{EVENT_KIND[r.kind]?.label ?? r.kind}</td>
                    <td className={cell}>{r.urgent && <b>[ด่วน] </b>}{r.title}{r.book_no && <span className="block text-xs">หนังสือเลขรับ {r.book_no}</span>}</td>
                    <td className={cell}>{r.place}</td>
                    <td className={cell}>{r.owner_name}</td>
                    <td className={`${cell} text-center`}>{r.present || r.leave || r.official ? `${r.present}/${r.invited}${r.leave ? ` ลา ${r.leave}` : ""}${r.official ? ` ราชการ ${r.official}` : ""}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3">รวม {rows.length} รายการ{byKind.length ? ` · ${byKind.map((x) => `${x.label} ${x.n}`).join(" · ")}` : ""}</p>
      </article>
    </div>
  );
}
