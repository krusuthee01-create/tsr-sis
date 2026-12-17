import { Card, SectionTitle, Stat } from "@/components/ui";
import { THAI_MONTHS_SHORT } from "@/lib/thai-date";
import { CYCLE_STEPS, TOPIC_TYPES } from "@/lib/plc";
import { ExportButton } from "../work/export-button";
import { StaffAvatar, type AvatarPerson } from "@/components/staff-avatar";

export type SumRow = { act_date: string; topic_type: string; cycle_step: string | null; learning_area: string | null; hours: number | null; status: string; legacy_type: string | null };
export type HourRow = { staff_id: string; name: string; person?: AvatarPerson; area: string | null; sessions: number; hours: number };

/** สรุป PLC: สถิติ กราฟตามประเภท เดือน กลุ่มสาระ ขั้นวงจร และชั่วโมง PLC รายคน (ใช้ประกอบ วPA) */
export function PlcSummary({ rows, hours, manager, label }: { rows: SumRow[]; hours: HourRow[]; manager: boolean; label: string }) {
  const done = rows.filter((r) => r.status !== "draft");
  const totalHours = done.reduce((s, r) => s + Number(r.hours ?? 0), 0);
  const certified = done.filter((r) => r.status === "certified").length;
  const count = <K extends string>(key: (r: SumRow) => K | null | undefined) => {
    const m = new Map<string, number>();
    for (const r of done) { const k = key(r) || "ไม่ระบุ"; m.set(k, (m.get(k) ?? 0) + 1); }
    return m;
  };
  const byType = [...count((r) => r.topic_type)].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k: TOPIC_TYPES[k]?.label ?? k, v, color: TOPIC_TYPES[k]?.color ?? "#475569" }));
  const months = [...count((r) => r.act_date.slice(0, 7))].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => ({ k: `${THAI_MONTHS_SHORT[Number(k.slice(5, 7)) - 1]} ${String(Number(k.slice(0, 4)) + 543).slice(2)}`, v, color: "#047857" }));
  const byArea = [...count((r) => r.learning_area)].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, color: "#0369A1" }));
  const byStep = [...count((r) => (r.cycle_step ? CYCLE_STEPS[r.cycle_step]?.short : "ไม่ระบุขั้น"))].map(([k, v]) => ({ k, v, color: "#7C3AED" }));
  const zero = hours.filter((h) => h.sessions === 0).length;
  const sorted = [...hours].sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name, "th"));
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="ครั้งที่บันทึก" value={done.length} sub={label} tone="green" />
        <Stat label="ชั่วโมงรวม (ตามบันทึก)" value={fmt(totalHours)} tone="blue" />
        <Stat label="รับรองแล้ว" value={done.length ? `${Math.round((certified / done.length) * 100)}%` : "—"} sub={`${certified} จาก ${done.length} ครั้ง`} tone="amber" />
        {manager
          ? <Stat label="ครูที่เข้าร่วม PLC" value={hours.length - zero} sub={zero ? `ยังไม่มีชั่วโมง ${zero} คน` : "ครบทุกคน"} tone="gray" />
          : <Stat label="ชั่วโมง PLC ของฉัน" value={fmt(hours[0]?.hours ?? 0)} sub={`${hours[0]?.sessions ?? 0} ครั้ง`} tone="gray" />}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Bars title="ตามประเภทหัวข้อ" data={byType} />
        <Bars title="รายเดือน" data={months} />
        <Bars title="ตามกลุ่มสาระการเรียนรู้" data={byArea} />
        <Bars title="ตามขั้นของวงจร PLC" data={byStep} />
      </div>
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle>ชั่วโมง PLC รายบุคคล <span className="text-base font-normal text-muted">({label})</span></SectionTitle>
          <div className="flex-1" />
          <ExportButton filename={`ชั่วโมง-PLC-${label.replace(/\s|\//g, "-")}.xlsx`} sheet="ชั่วโมง PLC"
            rows={[["ที่", "ชื่อ-สกุล", "กลุ่มสาระ", "จำนวนครั้ง", "ชั่วโมง"], ...sorted.map((h, i) => [i + 1, h.name, h.area ?? "", h.sessions, h.hours])]} widths={[6, 32, 28, 12, 10]} />
        </div>
        <p className="text-sm text-muted">นับจากรายชื่อสมาชิกที่เลือกจากทะเบียนครู ในบันทึกที่ส่งแล้ว (ไม่นับร่าง) · ใช้ประกอบชั่วโมงการมีส่วนร่วมใน PLC ของ วPA</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] text-left">
            <thead><tr className="border-b border-line text-sm text-muted"><th className="py-2 pr-2">ที่</th><th className="py-2 pr-2">ชื่อ-สกุล</th><th className="py-2 pr-2">กลุ่มสาระ</th><th className="py-2 pr-2 text-right">ครั้ง</th><th className="py-2 text-right">ชั่วโมง</th></tr></thead>
            <tbody>
              {sorted.map((h, i) => (
                <tr key={h.staff_id} className={`border-b border-line last:border-0 ${h.sessions === 0 ? "text-muted" : ""}`}>
                  <td className="py-2 pr-2">{i + 1}</td><td className="py-2 pr-2 font-medium"><span className="flex items-center gap-2">{h.person && <StaffAvatar person={h.person} size="xs" />}{h.name}</span></td><td className="py-2 pr-2 text-sm">{h.area ?? "—"}</td>
                  <td className="py-2 pr-2 text-right">{h.sessions}</td><td className="py-2 text-right font-bold">{fmt(h.hours)}</td>
                </tr>
              ))}
              {!sorted.length && <tr><td colSpan={5} className="py-4 text-center text-muted">ยังไม่มีข้อมูล</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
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
