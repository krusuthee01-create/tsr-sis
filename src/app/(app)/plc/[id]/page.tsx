import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, PencilSimple, Printer } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, LinkButton } from "@/components/ui";
import { formatThaiDate } from "@/lib/thai-date";
import { decodeFileName } from "@/lib/schedule";
import { CYCLE_STEPS, NEXT_STEP, PLAN_CHECK, PLC_ITEMS, PLC_STATUS as STATUS, TOPIC_TYPES, plcImageSrc, youtubeId } from "@/lib/plc";
import { fullName } from "@/lib/domain";
import { CertifyPanel } from "./certify-panel";
import { PLC_COLS, canManagePlc, prevRecord, signedUrls } from "../data";

export const metadata = { title: "บันทึก PLC" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Rec = Record<string, unknown> & {
  id: string; title: string; group_name: string; act_date: string; start_time: string | null; end_time: string | null; hours: number | null;
  round_no: number | null; learning_area: string | null; topic_type: string; cycle_step: string | null; prev_id: string | null; location: string | null;
  model_name: string | null; subject_label: string | null; class_label: string | null; lesson_topic: string | null; plan_check: Record<string, string> | null;
  plan_file: string | null; photos: string[]; video_url: string | null; created_by: string | null; status: string; legacy_pdf: string | null; legacy_type: string | null;
};

export default async function PlcDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const profile = await getProfile();
  const sb = await supabaseServer();
  const { data } = await sb.from("plc_records").select(PLC_COLS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const r = data as unknown as Rec;
  const [manager, prev, mem, urls, next] = await Promise.all([
    canManagePlc(sb),
    prevRecord(sb, r.prev_id),
    sb.from("plc_members").select("seq, staff_id, name, role").eq("plc_id", id).order("seq"),
    signedUrls(sb, [...r.photos, r.plan_file]),
    sb.from("plc_records").select("id, title, cycle_step").eq("prev_id", id).limit(5),
  ]);
  const t = TOPIC_TYPES[r.topic_type] ?? TOPIC_TYPES.other;
  const st = STATUS[r.status] ?? STATUS.submitted;
  const mine = r.created_by === profile?.id;
  const canEdit = manager || (mine && r.status !== "certified");
  const members = (mem.data ?? []) as { seq: number; name: string; role: string | null }[];
  let certText: string | null = null;
  if (r.status === "certified" && r.certified_at) {
    const { data: c } = r.certified_by ? await sb.from("staff").select("prefix, first_name, last_name").eq("id", r.certified_by as string).maybeSingle() : { data: null };
    certText = `${c ? `โดย ${fullName(c)} ` : ""}เมื่อ ${formatThaiDate(new Date(new Date(r.certified_at as string).getTime() + 7 * 3600_000).toISOString().slice(0, 10))}`;
  }
  const nextStep = r.cycle_step ? NEXT_STEP[r.cycle_step] : undefined;
  const yt = youtubeId(r.video_url);
  const time = r.start_time ? `${r.start_time.slice(0, 5)}${r.end_time ? `–${r.end_time.slice(0, 5)}` : ""} น.` : "";

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title={r.title} module="plc" back="/plc" help="plc"
        subtitle={`${r.group_name}${r.round_no ? ` · ครั้งที่ ${r.round_no}` : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`/plc/${id}/print`} variant="secondary"><Printer size={20} /> พิมพ์ / PDF</LinkButton>
            {canEdit && <LinkButton href={`/plc/${id}/edit`} variant="secondary"><PencilSimple size={20} /> แก้ไข</LinkButton>}
          </div>
        } />
      {manager && <CertifyPanel id={id} status={r.status} certifiedText={certText} />}
      {!manager && r.status === "certified" && certText && <p className="rounded-xl bg-emerald-50 p-3 font-medium text-emerald-900">รับรองแล้ว · {certText}</p>}

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="rounded-full px-2.5 py-0.5 font-bold text-white" style={{ background: t.color }}>{t.label}</span>
          {r.cycle_step && <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">{CYCLE_STEPS[r.cycle_step]?.label}</span>}
          {r.legacy_type && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">ระบบเดิม {r.legacy_type}</span>}
          <span className={`rounded-full px-2.5 py-0.5 font-semibold ${st.cls}`}>{st.label}</span>
        </div>
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
          <Item k="วันที่">{formatThaiDate(r.act_date)} {time}{r.hours ? ` (${r.hours} ชม.)` : ""}</Item>
          {r.learning_area && <Item k="กลุ่มสาระ">{r.learning_area}</Item>}
          {r.location && <Item k="สถานที่">{r.location}</Item>}
          {prev && <Item k="ต่อจาก"><Link href={`/plc/${prev.id}`} className="font-semibold text-navy-700 underline">{prev.title}</Link></Item>}
          {(next.data ?? []).map((n) => <Item key={n.id} k="ขั้นถัดไป"><Link href={`/plc/${n.id}`} className="font-semibold text-navy-700 underline">{n.title}</Link></Item>)}
        </dl>
        {t.lesson && (r.model_name || r.subject_label || r.lesson_topic) && (
          <dl className="grid gap-x-4 gap-y-1 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
            {r.model_name && <Item k={t.supervision ? "ครูผู้รับการนิเทศ" : "ครูต้นแบบ"}>{r.model_name}</Item>}
            {r.subject_label && <Item k="รายวิชา">{r.subject_label}{r.class_label ? ` ชั้น ${r.class_label}` : ""}</Item>}
            {r.lesson_topic && <Item k="เรื่อง">{r.lesson_topic}</Item>}
            {r.plan_file && <Item k="ไฟล์แผน"><a href={urls[r.plan_file] ?? r.plan_file} target="_blank" rel="noreferrer" className="font-semibold text-navy-700 underline">{r.plan_file.startsWith("http") ? "เปิดไฟล์" : decodeFileName(r.plan_file)}</a></Item>}
          </dl>
        )}
      </Card>

      <Card className="flex flex-col gap-4">
        {PLC_ITEMS.map((it) => (
          <section key={it.key}>
            <h2 className="font-bold">{it.no}. {it.label}</h2>
            <p className="mt-1 whitespace-pre-wrap">{(r[it.key] as string | null) || <span className="text-muted">—</span>}</p>
          </section>
        ))}
        {t.lesson && r.plan_check && Object.keys(r.plan_check).length > 0 && (
          <section>
            <h2 className="font-bold">รายการพิจารณาแผน</h2>
            <ol className="mt-1 list-decimal pl-6">{PLAN_CHECK.map((l, i) => <li key={i}><b>{l}</b>: {r.plan_check?.[String(i)] || "—"}</li>)}</ol>
          </section>
        )}
        <section>
          <h2 className="font-bold">7. รูปภาพประกอบ</h2>
          {r.photos.length ? (
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.photos.map((p) => <a key={p} href={urls[p] ?? p} target="_blank" rel="noreferrer" className="aspect-[4/3] overflow-hidden rounded-xl bg-slate-100"><img src={plcImageSrc(p, urls, 800)} alt="ภาพกิจกรรม" referrerPolicy="no-referrer" loading="lazy" className="size-full object-cover" /></a>)}
            </div>
          ) : <p className="text-muted">—</p>}
          {yt && <iframe className="mt-3 aspect-video w-full rounded-xl" src={`https://www.youtube-nocookie.com/embed/${yt}`} title="วิดีโอกิจกรรม" allowFullScreen />}
          {r.video_url && !yt && <p className="mt-2"><a href={r.video_url} target="_blank" rel="noreferrer" className="font-semibold text-navy-700 underline">เปิดวิดีโอ</a></p>}
        </section>
      </Card>

      <Card className="flex flex-col gap-2">
        <h2 className="font-bold">สมาชิกที่เข้าร่วม ({members.length} คน)</h2>
        <ol className="list-decimal pl-6">{members.map((m) => <li key={m.seq}>{m.name}{m.role ? <span className="text-muted"> · {m.role}</span> : null}</li>)}</ol>
      </Card>

      {mine && nextStep && !(next.data ?? []).length && (
        <LinkButton href={`/plc/new?prev=${id}`}><ArrowRight size={20} /> บันทึกขั้นถัดไป: {CYCLE_STEPS[nextStep].short}</LinkButton>
      )}
    </div>
  );
}

function Item({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex gap-2"><dt className="shrink-0 font-semibold text-muted">{k}</dt><dd>{children}</dd></div>;
}
