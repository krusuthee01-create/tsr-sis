import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowSquareOut, ClipboardText, PencilSimple, Printer, VideoCamera } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, LinkButton, SectionTitle } from "@/components/ui";
import { formatThaiDate, formatThaiDateTime, todayISO } from "@/lib/thai-date";
import { photoSrc } from "../photo-src";
import { BOOKING_STATUS, RATING_TONE, docStatusOf, isBookingStatus, nextStep, periodText, type Question, type Section } from "@/lib/supervision";
import { fullName, type StaffName } from "../../work/data";
import { BOOKING_SELECT, canViewAllSup, isCoordinator, type BookingRow } from "../data";
import { SupWorkEvidence } from "./work-evidence";
import { AcknowledgeForm, CancelDelete, DecidePanel, DocsForm, FileList, PhotoUpload, ReviewDocs, UnpublishButton, type FileItem } from "./sup-actions";

export const metadata = { title: "รายละเอียดการนิเทศ" };

type FileRow = { id: string; kind: string; name: string; drive_file_id: string | null; external_url: string | null };
type EventRow = { id: number; action: string; actor_name: string | null; note: string | null; created_at: string };
type EvalRow = {
  status: string; supervisor_name: string | null; questions: Question[]; scores: Record<string, number>; sections: Section[];
  raw_score: number | null; max_score: number | null; percent: number | null; rating: string | null;
  strengths: string | null; improvements: string | null; suggestions: string | null; legacy_format: boolean;
  published_at: string | null; acknowledged_at: string | null; teacher_note: string | null;
};
const ACTION: Record<string, string> = {
  book: "จองนิเทศ", edit: "แก้ไขการจอง", approve: "อนุมัติ + มอบหมายผู้นิเทศ", return: "ส่งกลับให้แก้ไข", reassign: "เปลี่ยนผู้นิเทศ", cancel: "ยกเลิก",
  file: "แนบเอกสาร", unfile: "ลบไฟล์", docs: "ส่งเอกสารให้ผู้นิเทศตรวจ", docs_pass: "เอกสารผ่าน", docs_revision: "ให้แก้ไขเอกสาร",
  photo: "อัปโหลดภาพกิจกรรม", publish: "ประกาศผลการนิเทศ", unpublish: "ยกเลิกการประกาศผล", acknowledge: "ครูรับทราบผล",
  import: "นำเข้าจากระบบเดิม",
};


export default async function SupervisionDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [profile, { data: row }, { data: files }, { data: events }, { data: ev }] = await Promise.all([
    getProfile(),
    sb.from("supervision_bookings").select(BOOKING_SELECT).eq("id", id).maybeSingle(),
    sb.from("supervision_files").select("id, kind, name, drive_file_id, external_url").eq("booking_id", id).order("created_at"),
    sb.from("supervision_events").select("id, action, actor_name, note, created_at").eq("booking_id", id).order("id", { ascending: false }),
    sb.from("supervision_evaluations").select("status, supervisor_name, questions, scores, sections, raw_score, max_score, percent, rating, strengths, improvements, suggestions, legacy_format, published_at, acknowledged_at, teacher_note").eq("booking_id", id).maybeSingle(),
  ]);
  if (!row) notFound();
  const b = row as unknown as BookingRow;
  const e = ev as EvalRow | null;
  const me = profile?.id ?? "";
  const owner = b.staff_id === me;
  const supervisor = b.supervisor_id === me;
  const coord = isCoordinator(profile);
  const viewAll = canViewAllSup(profile);
  const involved = owner || supervisor || viewAll;
  const today = todayISO();
  const fileRows = (files ?? []) as FileRow[];
  const docs = fileRows.filter((f) => f.kind !== "photo");
  const photos = fileRows.filter((f) => f.kind === "photo");
  const counts = fileRows.reduce<Record<string, number>>((m, f) => ({ ...m, [f.kind]: (m[f.kind] ?? 0) + 1 }), {});
  const st = isBookingStatus(b.status) ? BOOKING_STATUS[b.status] : BOOKING_STATUS.pending;
  const doc = docStatusOf(b.doc_status);
  const step = nextStep({ ...b, evaluation_status: e?.status ?? null, acknowledged: Boolean(e?.acknowledged_at) }, today, owner ? "owner" : supervisor ? "supervisor" : "viewer");
  const open = !["completed", "cancelled"].includes(b.status);

  const [{ data: plan }, { data: myPlans }, { data: sups }] = await Promise.all([
    b.plan_work_id ? sb.from("work_submissions").select("id, title, status").eq("id", b.plan_work_id).maybeSingle() : Promise.resolve({ data: null }),
    owner && b.status === "confirmed" && b.doc_status !== "passed"
      ? sb.from("work_submissions").select("id, title, year, term").eq("staff_id", me).eq("kind", "lesson_plan").neq("status", "draft").order("submitted_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [] }),
    coord && open ? sb.from("supervision_supervisors").select("staff_id, staff:staff!inner(prefix, first_name, last_name, active)").eq("year", b.year).order("sort") : Promise.resolve({ data: [] }),
  ]);
  const supervisors = ((sups ?? []) as unknown as { staff_id: string; staff: StaffName & { active: boolean } }[])
    .filter((s) => s.staff.active && s.staff_id !== b.staff_id).map((s) => ({ id: s.staff_id, name: fullName(s.staff) }));
  const fileItems = (list: FileRow[]): FileItem[] => list.map((f) => ({ id: f.id, name: f.name, kind: f.kind, external: !f.drive_file_id }));
  const canEditBooking = coord ? open : owner && ["pending", "returned"].includes(b.status);
  const canEditDocs = owner && b.status === "confirmed" && b.doc_status !== "passed";
  const canPhoto = owner && ["confirmed", "completed"].includes(b.status) && b.obs_date <= today;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title={`นิเทศ: ${fullName(b.teacher)}`} module="supervision" back="/supervision" help="supervision"
        subtitle={`${b.subject_label} · ${b.room_label} · ${formatThaiDate(b.obs_date, "weekday")} ${periodText(b.period, b.start_time, b.end_time)}`}
        actions={(canEditBooking || e) ? (
          <div className="flex flex-wrap gap-2">
            {canEditBooking && <LinkButton href={`/supervision/${id}/edit`} variant="secondary"><PencilSimple size={20} /> แก้ไขการจอง</LinkButton>}
            {e && <LinkButton href={`/supervision/${id}/print`} variant="secondary"><Printer size={20} /> พิมพ์แบบบันทึก</LinkButton>}
          </div>
        ) : undefined} />

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={st.tone}>{st.label}</Badge>
          {b.status === "confirmed" && <Badge tone={doc.tone}>{doc.label}</Badge>}
          {e?.status === "published" && e.rating && <Badge tone={RATING_TONE[e.rating] ?? "gray"}>ผล: {e.rating} ({e.percent}%)</Badge>}
          {e?.status === "published" && (e.acknowledged_at ? <Badge tone="green">ครูรับทราบแล้ว</Badge> : <Badge tone="amber">รอครูรับทราบ</Badge>)}
          {b.legacy_id && <Badge>จากระบบเดิม</Badge>}
        </div>
        {step && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">ขั้นถัดไป: {step}</p>}
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <Info k="ครูผู้รับการนิเทศ" v={fullName(b.teacher)} />
          <Info k="ผู้นิเทศ" v={b.supervisor ? fullName(b.supervisor) : "ยังไม่มอบหมาย"} />
          <Info k="วันที่ / เวลา" v={`${formatThaiDate(b.obs_date, "long")} · ${periodText(b.period, b.start_time, b.end_time)}`} />
          <Info k="ชั้น/ห้อง · รายวิชา" v={`${b.room_label} · ${b.subject_label}`} />
          {b.topic && <Info k="หน่วย / เรื่อง" v={b.topic} />}
          <Info k="ภาคเรียน" v={`${b.term}/${b.year}`} />
          {b.admin_note && <Info k="หมายเหตุผู้ประสานงาน" v={b.admin_note} wide />}
        </dl>
        {involved && (
          <CancelDelete id={id} canDelete={coord}
            canCancel={open && !e && (coord || (owner && b.obs_date >= today))} />
        )}
      </Card>

      {coord && open && (
        <Card>
          <SectionTitle>{b.status === "confirmed" ? "ผู้นิเทศ" : "พิจารณาการจอง"}</SectionTitle>
          <DecidePanel id={id} status={b.status} current={b.supervisor_id} supervisors={supervisors} hasEvaluation={Boolean(e)} />
        </Card>
      )}

      {involved && b.status !== "pending" && b.status !== "returned" && b.status !== "cancelled" && (
        <Card className="flex flex-col gap-3">
          <SectionTitle>เอกสารประกอบการนิเทศ</SectionTitle>
          {b.doc_review_note && b.doc_status && (
            <p className={`rounded-xl px-3 py-2 text-sm ${b.doc_status === "revision" ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"}`}>
              <b>ความเห็นผู้นิเทศ:</b> {b.doc_review_note}
            </p>
          )}
          {plan && (
            <p className="text-sm">แผนจากเมนูส่งงาน: <Link href={`/work/${plan.id}`} className="font-semibold text-navy-700 underline">{plan.title as string}</Link></p>
          )}
          {b.video_url && (
            <a href={b.video_url} target="_blank" rel="noopener" className="inline-flex w-fit items-center gap-2 text-sm font-semibold text-navy-700 underline">
              <VideoCamera size={20} /> คลิปการสอน <ArrowSquareOut size={16} />
            </a>
          )}
          {b.doc_note && <p className="text-sm text-slate-700">หมายเหตุจากครู: {b.doc_note}</p>}
          <FileList files={fileItems(docs)} bookingId={id} canRemove={canEditDocs} />
          {!docs.length && !plan && !b.video_url && <p className="text-sm text-muted">ยังไม่มีเอกสาร</p>}
          <SupWorkEvidence bookingId={id} term={b.term} year={b.year} />
          {canEditDocs && (
            <DocsForm id={id} counts={counts} plans={((myPlans ?? []) as { id: string; title: string; year: number; term: number }[]).map((p) => ({ id: p.id, title: `${p.title} (${p.term}/${p.year})` }))}
              initial={{ video_url: b.video_url ?? "", plan_work_id: b.plan_work_id ?? "", doc_note: b.doc_note ?? "" }} />
          )}
          {(supervisor || coord) && b.doc_status === "pending" && <ReviewDocs id={id} />}
        </Card>
      )}

      {involved && ["confirmed", "completed"].includes(b.status) && (
        <Card className="flex flex-col gap-3">
          <SectionTitle>ภาพกิจกรรมการนิเทศ</SectionTitle>
          {photos.length > 0 ? (
            <ul className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {photos.map((p) => (
                <li key={p.id} className="flex flex-col gap-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoSrc(p)} alt={p.name} loading="lazy" className="aspect-[4/3] w-full rounded-xl bg-slate-100 object-cover" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{b.obs_date > today ? `อัปโหลดภาพได้ตั้งแต่วันนิเทศ (${formatThaiDate(b.obs_date)})` : "ยังไม่มีภาพ"}</p>
          )}
          {canPhoto && <FileList files={fileItems(photos)} bookingId={id} canRemove />}
          {canPhoto && <PhotoUpload id={id} count={photos.length} />}
        </Card>
      )}

      {supervisor && ["confirmed", "completed"].includes(b.status) && e?.status !== "published" && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">บันทึกผลการนิเทศ</h2>
            <p className="text-sm text-muted">{e?.status === "draft" ? `บันทึกร่างไว้แล้ว (${e.raw_score ?? 0}/${e.max_score ?? 0} คะแนน)` : "ให้คะแนนรายข้อ และเขียนจุดเด่น สิ่งที่ควรพัฒนา ข้อเสนอแนะ"}</p>
          </div>
          <LinkButton href={`/supervision/${id}/evaluate`}><ClipboardText size={20} /> {e?.status === "draft" ? "แก้ไข / ประกาศผล" : "ประเมิน"}</LinkButton>
        </Card>
      )}

      {e && (e.status === "published" || supervisor || viewAll) && <EvaluationView e={e} />}
      {e?.status === "published" && coord && !e.legacy_format && <div className="-mt-2"><UnpublishButton id={id} /></div>}
      {owner && e?.status === "published" && !e.acknowledged_at && (
        <Card><SectionTitle>รับทราบผลการนิเทศ</SectionTitle><AcknowledgeForm id={id} /></Card>
      )}

      {involved && (events ?? []).length > 0 && (
        <Card>
          <SectionTitle>ประวัติ</SectionTitle>
          <ol className="flex flex-col gap-2 text-sm">
            {((events ?? []) as EventRow[]).map((x) => (
              <li key={x.id} className="flex flex-wrap gap-x-2 border-b border-slate-100 pb-2 last:border-0">
                <span className="font-semibold">{ACTION[x.action] ?? x.action}</span>
                <span className="text-slate-600">{x.actor_name ?? ""}</span>
                <span className="text-muted">{formatThaiDateTime(x.created_at)}</span>
                {x.note && <span className="w-full text-slate-700">{x.note}</span>}
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}

function Info({ k, v, wide }: { k: string; v: string; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-xs font-semibold text-muted">{k}</dt>
      <dd className="font-semibold">{v}</dd>
    </div>
  );
}

function EvaluationView({ e }: { e: EvalRow }) {
  const topics = [...new Set(e.questions.map((q) => q.topic))];
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">ผลการนิเทศ {e.status === "draft" && <Badge tone="amber">ร่าง — ครูยังไม่เห็น</Badge>}</h2>
        <p className="text-sm text-muted">{e.supervisor_name ?? ""}{e.published_at ? ` · ประกาศ ${formatThaiDateTime(e.published_at)}` : ""}</p>
      </div>
      {e.percent !== null && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 p-3">
          <div><p className="text-xs font-semibold text-muted">คะแนนรวม</p><p className="text-2xl font-bold">{e.raw_score}/{e.max_score}</p></div>
          <div><p className="text-xs font-semibold text-muted">ร้อยละ</p><p className="text-2xl font-bold">{e.percent}</p></div>
          {e.rating && <div><p className="text-xs font-semibold text-muted">ระดับ</p><Badge tone={RATING_TONE[e.rating] ?? "gray"} className="text-base">{e.rating}</Badge></div>}
        </div>
      )}
      {e.sections.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted"><th className="py-2">ด้าน</th><th className="whitespace-nowrap py-2 pl-3 text-right">คะแนน</th><th className="whitespace-nowrap py-2 pl-3 text-right">ร้อยละ</th></tr></thead>
            <tbody>
              {e.sections.map((s) => (
                <tr key={s.topic} className="border-b border-slate-100"><td className="py-2">{s.topic}</td><td className="whitespace-nowrap py-2 pl-3 text-right">{s.score}/{s.max}</td><td className="whitespace-nowrap py-2 pl-3 text-right font-semibold">{s.percent ?? "-"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className="rounded-xl border border-slate-200 p-3">
        <summary className="cursor-pointer text-sm font-semibold">คะแนนรายข้อ ({e.questions.length} ข้อ)</summary>
        <div className="mt-2 flex flex-col gap-3">
          {topics.map((t) => (
            <div key={t}>
              <p className="text-sm font-bold">{t}</p>
              <ul className="mt-1 flex flex-col gap-1 text-sm">
                {e.questions.filter((q) => q.topic === t).map((q) => (
                  <li key={q.id} className="flex gap-3"><span className="flex-1 text-slate-700">{q.sub}</span><span className="w-8 shrink-0 text-right font-bold">{e.scores[q.id] ?? "-"}</span></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
      {[["จุดเด่น", e.strengths], ["สิ่งที่ควรพัฒนา", e.improvements], ["ข้อเสนอแนะ", e.suggestions]].map(([k, v]) => v ? (
        <div key={k}><p className="text-sm font-bold">{k}</p><p className="whitespace-pre-line text-sm text-slate-800">{v}</p></div>
      ) : null)}
      {e.acknowledged_at && (
        <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">ครูรับทราบผลเมื่อ {formatThaiDateTime(e.acknowledged_at)}{e.teacher_note ? ` — ${e.teacher_note}` : ""}</p>
      )}
    </Card>
  );
}
