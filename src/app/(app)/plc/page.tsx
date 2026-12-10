import Link from "next/link";
import { Plus, UsersFour } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState, LinkButton, LinkTabs } from "@/components/ui";
import { formatThaiDate } from "@/lib/thai-date";
import { CYCLE_STEPS, PLC_STATUS as STATUS, TOPIC_TYPES } from "@/lib/plc";
import { canManagePlc } from "./data";

export const metadata = { title: "PLC ชุมชนการเรียนรู้" };

type Row = { id: string; act_date: string; title: string; group_name: string; learning_area: string | null; topic_type: string; cycle_step: string | null; hours: number | null; round_no: number | null; status: string; created_by: string | null; legacy_type: string | null };

export default async function PlcPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  const sb = await supabaseServer();
  const manager = await canManagePlc(sb);
  const tab = manager && (sp.t === "all" || sp.t === "queue") ? sp.t : "mine";
  const { data } = await sb.from("plc_records")
    .select("id, act_date, title, group_name, learning_area, topic_type, cycle_step, hours, round_no, status, created_by, legacy_type")
    .order("act_date", { ascending: false }).order("created_at", { ascending: false }).limit(1000);
  const all = (data ?? []) as Row[];
  // ของฉัน = ฉันบันทึก หรือเป็นสมาชิก (RLS ให้เห็นเฉพาะนี้อยู่แล้วสำหรับครูทั่วไป)
  const queue = all.filter((r) => r.status === "submitted");
  const rows = !manager ? all : tab === "mine" ? all.filter((r) => r.created_by === profile?.id) : tab === "queue" ? queue : all;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title="PLC ชุมชนการเรียนรู้ทางวิชาชีพ" module="plc" help="plc"
        subtitle="บันทึกกิจกรรม PLC ตามแบบบันทึก 7 ข้อ พร้อมคำถามนำช่วยวิเคราะห์และวางแผน"
        actions={<LinkButton href="/plc/new" variant="secondary"><Plus size={20} weight="bold" /> บันทึก PLC</LinkButton>} />
      {manager && <LinkTabs tabs={[{ id: "mine", label: "ที่ฉันบันทึก", href: "/plc" }, { id: "queue", label: `รอรับรอง (${queue.length})`, href: "/plc?t=queue" }, { id: "all", label: "ทั้งโรงเรียน", href: "/plc?t=all" }]} current={tab} />}
      {rows.length === 0 && tab === "queue" ? (
        <EmptyState icon={<UsersFour size={40} className="text-emerald-600" />} title="ไม่มีบันทึกรอรับรอง">รับรองครบแล้ว</EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState icon={<UsersFour size={40} className="text-emerald-600" />} title="ยังไม่มีบันทึก PLC">
          กด “บันทึก PLC” เพื่อเริ่มบันทึกกิจกรรมครั้งแรก — ระบบมีคำถามนำในแต่ละข้อตามประเภทหัวข้อ
        </EmptyState>
      ) : (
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
      )}
    </div>
  );
}
