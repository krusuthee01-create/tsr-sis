import Link from "next/link";
import { MagnifyingGlass, Plus, UsersFour } from "@phosphor-icons/react/dist/ssr";
import { getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Button, Card, EmptyState, LinkButton, LinkTabs } from "@/components/ui";
import { formatThaiDate, todayISO } from "@/lib/thai-date";
import { fullName } from "@/lib/domain";
import { LEARNING_AREAS } from "@/lib/work";
import { withBase } from "@/lib/base-path";
import { CYCLE_STEPS, PLC_STATUS as STATUS, TOPIC_TYPES } from "@/lib/plc";
import { canManagePlc } from "./data";
import { PlcSummary, type HourRow } from "./summary";

export const metadata = { title: "PLC ชุมชนการเรียนรู้" };

type Row = {
  id: string; year: number; term: number; act_date: string; title: string; group_name: string; learning_area: string | null; topic_type: string;
  cycle_step: string | null; hours: number | null; round_no: number | null; status: string; created_by: string | null; legacy_type: string | null;
  issue: string | null; lesson_topic: string | null; model_name: string | null;
};
type SP = { t?: string; y?: string; term?: string; q?: string; type?: string; area?: string };

/** ปีการศึกษาของวันนี้ (เปิดเทอม พ.ค.) */
function academicYearToday(): number {
  const [y, m] = todayISO().split("-").map(Number);
  return y + 543 - (m < 5 ? 1 : 0);
}

export default async function PlcPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const [profile, settings, sb] = await Promise.all([getProfile(), getSettings(), supabaseServer()]);
  const manager = await canManagePlc(sb);
  const tabIds = manager ? ["mine", "queue", "all", "summary"] : ["mine", "summary"];
  const tab = tabIds.includes(sp.t ?? "") ? sp.t! : "mine";

  const { data: ys } = await sb.from("plc_records").select("year").limit(5000);
  const current = settings?.current_year ?? academicYearToday();
  const years = [...new Set([current, ...((ys ?? []) as { year: number }[]).map((r) => r.year)])].sort((a, b) => b - a);
  const year = years.includes(Number(sp.y)) ? Number(sp.y) : current;
  const term = sp.term === "1" || sp.term === "2" ? Number(sp.term) : null;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const type = sp.type && TOPIC_TYPES[sp.type] ? sp.type : "";
  const area = sp.area?.trim().slice(0, 100) ?? "";

  // รอรับรอง: ทุกปี (ไม่ให้ตกหล่น)
  let query = sb.from("plc_records")
    .select("id, year, term, act_date, title, group_name, learning_area, topic_type, cycle_step, hours, round_no, status, created_by, legacy_type, issue, lesson_topic, model_name");
  if (tab !== "queue") query = query.eq("year", year);
  if (tab !== "queue" && term) query = query.eq("term", term);
  const { data } = await query.order("act_date", { ascending: false }).order("created_at", { ascending: false }).limit(3000);
  const all = (data ?? []) as Row[];
  const qq = q.replace(/\s+/g, "").toLowerCase();
  const filtered = all.filter((r) =>
    (!type || r.topic_type === type) && (!area || (r.learning_area ?? "") === area) &&
    (!qq || [r.title, r.group_name, r.issue, r.lesson_topic, r.model_name].some((v) => (v ?? "").replace(/\s+/g, "").toLowerCase().includes(qq))));

  const { count: queueCount } = manager ? await sb.from("plc_records").select("id", { count: "exact", head: true }).eq("status", "submitted") : { count: 0 };
  const rows = tab === "queue" ? filtered.filter((r) => r.status === "submitted")
    : tab === "mine" && manager ? filtered.filter((r) => r.created_by === profile?.id) : filtered;
  const label = `${term ? `ภาคเรียนที่ ${term}/` : "ปีการศึกษา "}${year}`;
  const keep = (extra: Record<string, string>) => `/plc?${new URLSearchParams({ ...Object.fromEntries(Object.entries({ y: sp.y, term: sp.term, q: sp.q, type: sp.type, area: sp.area }).filter(([, v]) => v)) as Record<string, string>, ...extra })}`;
  const labels: Record<string, string> = { mine: manager ? "ที่ฉันบันทึก" : "บันทึก PLC", queue: `รอรับรอง (${queueCount ?? 0})`, all: "ทั้งโรงเรียน", summary: manager ? "สรุป / ชั่วโมงรายคน" : "สรุปของฉัน" };

  let hours: HourRow[] = [];
  if (tab === "summary") {
    const [{ data: h }, { data: st }] = await Promise.all([
      sb.rpc("plc_hours", { p_year: year, p_term: term }),
      manager ? sb.from("staff").select("id, prefix, first_name, last_name, learning_area, photo_file_id").eq("active", true).eq("approved", true).order("first_name")
        : sb.from("staff").select("id, prefix, first_name, last_name, learning_area, photo_file_id").eq("id", profile?.id ?? ""),
    ]);
    const byId = new Map(((h ?? []) as { staff_id: string; sessions: number; hours: number }[]).map((x) => [x.staff_id, x]));
    hours = ((st ?? []) as { id: string; prefix: string | null; first_name: string; last_name: string | null; learning_area: string | null; photo_file_id: string | null }[])
      .map((s) => ({ staff_id: s.id, name: fullName(s), person: { id: s.id, prefix: s.prefix, first_name: s.first_name, last_name: s.last_name, photo_file_id: s.photo_file_id }, area: s.learning_area, sessions: Number(byId.get(s.id)?.sessions ?? 0), hours: Number(byId.get(s.id)?.hours ?? 0) }));
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="PLC ชุมชนการเรียนรู้ทางวิชาชีพ" module="plc" help="plc"
        subtitle="บันทึกกิจกรรม PLC ตามแบบบันทึก 7 ข้อ พร้อมคำถามนำช่วยวิเคราะห์และวางแผน"
        actions={<LinkButton href="/plc/new" variant="secondary"><Plus size={20} weight="bold" /> บันทึก PLC</LinkButton>} />
      <LinkTabs tabs={tabIds.map((id) => ({ id, label: labels[id], href: keep({ t: id }) }))} current={tab} />

      <form action={withBase("/plc")} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="t" value={tab} />
        {tab !== "queue" && (
          <>
            <label className="flex flex-col gap-1 text-sm font-semibold">ปีการศึกษา
              <select name="y" defaultValue={year} className="min-h-11 rounded-xl border border-line bg-white px-3 text-base font-normal">
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">ภาคเรียน
              <select name="term" defaultValue={term ?? ""} className="min-h-11 rounded-xl border border-line bg-white px-3 text-base font-normal">
                <option value="">ทั้งปี</option><option value="1">1</option><option value="2">2</option>
              </select>
            </label>
          </>
        )}
        {tab !== "summary" && (
          <>
            <label className="flex flex-col gap-1 text-sm font-semibold">ประเภทหัวข้อ
              <select name="type" defaultValue={type} className="min-h-11 rounded-xl border border-line bg-white px-3 text-base font-normal">
                <option value="">ทุกประเภท</option>
                {Object.entries(TOPIC_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">กลุ่มสาระ
              <select name="area" defaultValue={area} className="min-h-11 rounded-xl border border-line bg-white px-3 text-base font-normal">
                <option value="">ทุกกลุ่มสาระ</option>
                {LEARNING_AREAS.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold">ค้นหา
              <input name="q" defaultValue={q} placeholder="ชื่อกิจกรรม กลุ่ม ประเด็น ครูต้นแบบ" className="min-h-11 rounded-xl border border-line bg-white px-3 text-base font-normal" />
            </label>
          </>
        )}
        <Button type="submit" variant="secondary"><MagnifyingGlass size={20} /> แสดง</Button>
      </form>

      {tab === "summary" ? (
        <PlcSummary rows={filtered} hours={hours} manager={manager} label={label} />
      ) : rows.length === 0 ? (
        tab === "queue"
          ? <EmptyState icon={<UsersFour size={40} className="text-emerald-600" />} title="ไม่มีบันทึกรอรับรอง">รับรองครบแล้ว</EmptyState>
          : <EmptyState icon={<UsersFour size={40} className="text-emerald-600" />} title={q || type || area ? "ไม่พบบันทึกที่ตรงกับการค้นหา" : `ยังไม่มีบันทึก PLC ใน${label}`}>
              {q || type || area ? "ลองเปลี่ยนคำค้นหรือตัวกรอง" : "กด “บันทึก PLC” เพื่อเริ่มบันทึก — ระบบมีคำถามนำในแต่ละข้อตามประเภทหัวข้อ"}
            </EmptyState>
      ) : (
        <>
          <p className="text-sm text-muted">{rows.length} รายการ{tab !== "queue" ? ` · ${label}` : ""}</p>
          <div className="grid gap-3 md:grid-cols-2">
            {rows.map((r) => {
              const t = TOPIC_TYPES[r.topic_type] ?? TOPIC_TYPES.other;
              const st = STATUS[r.status] ?? STATUS.submitted;
              return (
                <Link key={r.id} href={`/plc/${r.id}`} className="block">
                  <Card className="flex h-full flex-col gap-2 border-l-4 hover:shadow-md" style={{ borderLeftColor: t.color }}>
                    <div className="flex flex-wrap items-center gap-1.5 text-sm">
                      <span className="rounded-full px-2 py-0.5 font-bold text-white" style={{ background: t.color }}>{t.label}</span>
                      {r.cycle_step && <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">{CYCLE_STEPS[r.cycle_step]?.short}</span>}
                      {r.legacy_type && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{r.legacy_type}</span>}
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${st.cls}`}>{st.label}</span>
                    </div>
                    <p className="text-lg font-bold leading-snug">{r.title}</p>
                    <p className="text-sm text-muted">
                      {formatThaiDate(r.act_date)}{r.round_no ? ` · ครั้งที่ ${r.round_no}` : ""}{r.hours ? ` · ${r.hours} ชม.` : ""}
                      <br />{r.group_name}{r.learning_area ? ` · ${r.learning_area}` : ""}
                    </p>
                  </Card>
                </Link>
              );
            })}
          </div>
        </>
      )}
      {(profile?.roles.includes("admin") || profile?.saraban_role === "director") && (tab === "all" || tab === "summary") && (
        <p className="text-center text-sm text-muted">ย้ายข้อมูลจากระบบรายงาน PLC เดิม (PLC-1/2/3): <Link href="/plc/import" className="font-semibold text-navy-700 underline">นำเข้าข้อมูล</Link></p>
      )}
    </div>
  );
}
