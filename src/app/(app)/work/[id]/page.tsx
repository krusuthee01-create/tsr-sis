import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowSquareOut, FileText, Printer, PencilSimple } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, SectionTitle } from "@/components/ui";
import { formatThaiDateTime } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { WORK_KINDS, driveFileId, isWorkKind, youtubeId, type WorkKind, type WorkStatus } from "@/lib/work";
import { fiscalYearOf, fmtHours, type TrainingDetails } from "@/lib/training";
import { formatThaiDate } from "@/lib/thai-date";
import { canReviewWork, fullName, type StaffName } from "../data";
import { StatusBadge } from "../status-badge";
import { OwnerActions, RemoveFileButton, ReviewPanel } from "./work-actions";

export const metadata = { title: "รายละเอียดงาน" };

type FileRow = { id: string; name: string; size: number | null; drive_file_id: string | null; external_url: string | null; created_at: string };
type EventRow = { id: number; action: string; actor_name: string | null; note: string | null; created_at: string };
const ACTION: Record<string, string> = { submit: "ส่งงาน", resubmit: "ส่งงานที่แก้ไขแล้ว", approve: "อนุมัติ", return: "ส่งคืนแก้ไข", file: "แนบไฟล์เพิ่ม", unfile: "ลบไฟล์" };

/** ลิงก์แสดงตัวอย่าง (/preview) ของไฟล์ระบบเดิม: ไฟล์ใน Drive หรือ Google Docs ที่แปลงจาก Word */
function legacyPreview(url: string | null): string | null {
  const doc = url?.match(/^https:\/\/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]+)/);
  if (doc) return `https://docs.google.com/${doc[1]}/d/${doc[2]}/preview`;
  const id = url?.match(/\/file\/d\/([A-Za-z0-9_-]+)/)?.[1] ?? url?.match(/[?&]id=([A-Za-z0-9_-]+)/)?.[1];
  return id ? `https://drive.google.com/file/d/${id}/preview` : null;
}

export default async function WorkDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  const [profile, { data: w }, { data: files }, { data: events }] = await Promise.all([
    getProfile(),
    sb.from("work_submissions").select("*, staff:staff!work_submissions_staff_id_fkey(prefix, first_name, last_name, position, academic_rank)").eq("id", id).maybeSingle(),
    sb.from("work_files").select("id, name, size, drive_file_id, external_url, created_at").eq("submission_id", id).order("created_at", { ascending: false }),
    sb.from("work_events").select("id, action, actor_name, note, created_at").eq("submission_id", id).order("id", { ascending: false }),
  ]);
  if (!w || !isWorkKind(w.kind)) notFound();
  const staff = w.staff as (StaffName & { position: string | null; academic_rank: string | null }) | null;
  const kind = w.kind as WorkKind;
  const k = WORK_KINDS[kind];
  const status = w.status as WorkStatus;
  const owner = w.staff_id === profile?.id;
  const reviewer = canReviewWork(profile);
  const fl = (files ?? []) as FileRow[];
  const review = (w.review ?? {}) as Record<string, string>;
  const first = fl.find((f) => f.drive_file_id && /\.pdf$/i.test(f.name)) ?? fl.find((f) => f.drive_file_id && /\.(png|jpe?g)$/i.test(f.name));
  const legacy = !first ? legacyPreview(fl.find((f) => f.external_url)?.external_url ?? null) : null;
  const media = kind === "teaching_media";
  const research = kind === "research";
  const training = kind === "training";
  const td = (w.details ?? {}) as TrainingDetails;
  const images = training ? fl.filter((f) => /\.(png|jpe?g)$/i.test(f.name) || (f.external_url && f.name.startsWith("ภาพกิจกรรม"))) : [];
  const mediaUrl = (w.media_url as string | null) ?? null;
  const yt = youtubeId(mediaUrl);
  const previewSrc = training ? (fl.find((f) => f.drive_file_id && /\.pdf$/i.test(f.name)) ? withBase(`/work/api/file/${fl.find((f) => f.drive_file_id && /\.pdf$/i.test(f.name))!.id}`) : null) : first ? withBase(`/work/api/file/${first.id}`) : legacy ?? (yt ? `https://www.youtube-nocookie.com/embed/${yt}` : legacyPreview(mediaUrl));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title={k.label} module={training ? "training" : "work"} back={training ? "/training" : "/work"} help={training ? "training" : "work"}
        subtitle={training && w.start_date ? `${fullName(staff)} · ปีงบประมาณ ${fiscalYearOf(w.start_date as string)}` : `${fullName(staff)} · ภาคเรียนที่ ${w.term}/${w.year}`}
        actions={(w.kind === "lesson_plan" || media || research || training) && status !== "draft" ? (
          <Link href={`/work/${id}/print`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/20 px-3 font-bold hover:bg-white/30"><Printer size={20} /> {training ? "พิมพ์แบบรายงาน" : "พิมพ์บันทึกข้อความ"}</Link>
        ) : undefined} />
      {sp.sent && status === "pending" && <p className="rounded-xl bg-green-50 p-3 font-semibold text-green-800" role="status">{training ? "ส่งรายงานเรียบร้อยแล้ว ผู้อำนวยการได้รับแจ้งเตือนแล้ว · กด \"พิมพ์แบบรายงาน\" ด้านบนเพื่อพิมพ์หรือบันทึกเป็น PDF" : "ส่งงานเรียบร้อยแล้ว ผู้บริหารได้รับแจ้งเตือนแล้ว"}</p>}
      {status === "draft" && owner && <p className="rounded-xl bg-amber-50 p-3 font-semibold text-amber-900" role="status">งานนี้ยังไม่ได้ส่ง — {media ? "ใส่ลิงก์สื่อ (แก้ไขรายละเอียด) หรือแนบไฟล์" : "แนบไฟล์อย่างน้อย 1 ไฟล์"} ระบบจะส่งให้ผู้บริหารตรวจทันที</p>}
      {media && status === "approved" && <p className="rounded-xl bg-green-50 p-3 font-semibold text-green-800" role="status">สื่อนี้อยู่ในคลังสื่อการเรียนรู้ของโรงเรียนแล้ว · <Link href="/library" className="underline">เปิดคลังสื่อ</Link> (เปิดชม {Number(w.views ?? 0)} ครั้ง)</p>}
      {research && status === "approved" && <p className="rounded-xl bg-green-50 p-3 font-semibold text-green-800" role="status">งานวิจัยนี้อยู่ในคลังวิจัยของโรงเรียนแล้ว · <Link href={`/research/${id}`} className="underline">เปิดในคลังวิจัย</Link> (เข้าชม {Number(w.views ?? 0)} ครั้ง · ขอไฟล์ {Number(w.downloads ?? 0)} ครั้ง)</p>}
      {status === "returned" && owner && <p className="rounded-xl bg-red-50 p-3 font-semibold text-red-800" role="status">ผู้บริหารส่งคืนให้แก้ไข — อ่านข้อเสนอแนะด้านล่าง แล้ว{training ? "กด \"แก้ไขรายละเอียด\" แล้วบันทึก" : `${media ? "แก้ไขรายละเอียด/ลิงก์ หรือ" : ""}แนบไฟล์ที่แก้ไขแล้ว`} ระบบจะส่งให้ตรวจอีกครั้ง</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex flex-col gap-4">
          {previewSrc && (
            <Card className="overflow-hidden p-0 md:p-0">
              <iframe src={previewSrc} title="ตัวอย่างเอกสาร" className={`${yt && !first ? "aspect-video" : "h-[70vh]"} w-full bg-slate-100`} allowFullScreen />
            </Card>
          )}
          {training && (td.takeaways || td.benefits) && (
            <Card className="flex flex-col gap-3">
              {td.takeaways && <Info label="1. สิ่งที่ได้รับจากการเข้าร่วม (สรุปสาระสำคัญ)" value={td.takeaways} />}
              {td.benefits && <Info label="2. ประโยชน์ที่ได้รับ และการนำไปประยุกต์ใช้" value={td.benefits} />}
            </Card>
          )}
          {images.length > 0 && (
            <Card>
              <SectionTitle>ภาพกิจกรรม ({images.length})</SectionTitle>
              <ul className="grid grid-cols-2 gap-2 md:grid-cols-3">
                {images.map((f) => {
                  const ext = f.external_url ? driveFileId(f.external_url) : null;
                  const src = f.drive_file_id ? withBase(`/work/api/file/${f.id}`) : ext ? `https://drive.google.com/thumbnail?id=${ext}&sz=w600` : null;
                  return src ? (
                    <li key={f.id}>
                      <a href={withBase(`/work/api/file/${f.id}`)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt={f.name} loading="lazy" referrerPolicy="no-referrer" className="aspect-[4/3] w-full object-cover" />
                      </a>
                    </li>
                  ) : null;
                })}
              </ul>
            </Card>
          )}
          <Card>
            <SectionTitle>ไฟล์ ({fl.length})</SectionTitle>
            {fl.length ? (
              <ul className="flex flex-col gap-2">
                {fl.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
                    <FileText size={20} className="shrink-0 text-navy-700" />
                    <a href={withBase(`/work/api/file/${f.id}`)} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-semibold text-navy-700 hover:underline">{f.name}</a>
                    {f.external_url && <span className="text-xs text-muted">จากระบบเดิม</span>}
                    <ArrowSquareOut size={18} className="text-muted" />
                    {owner && status !== "approved" && f.drive_file_id && <RemoveFileButton fileId={f.id} name={f.name} />}
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted">{training ? "ไม่มีไฟล์แนบ (ไม่บังคับ)" : research && mediaUrl ? "ไฟล์อยู่ในระบบคลังวิจัยเดิม (ลิงก์ด้านขวา)" : mediaUrl ? "สื่อนี้เป็นลิงก์ ไม่มีไฟล์แนบ" : "ยังไม่มีไฟล์"}</p>}
            {owner && status !== "approved" && <OwnerActions id={id} status={status} training={training} />}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2"><span className="text-sm text-muted">สถานะ</span><StatusBadge status={status} /></div>
            <Info label={training ? "ผู้รายงาน" : "ครูผู้สอน"} value={fullName(staff)} />
            <Info label="ตำแหน่ง" value={[staff?.position, staff?.academic_rank].filter(Boolean).join(" ") || "-"} />
            <Info label={training ? "กลุ่มสาระ/ฝ่าย" : "กลุ่มสาระ"} value={w.learning_area ?? "-"} />
            {training ? (
              <>
                <Info label="หัวข้อ" value={w.title} />
                <Info label="ประเภท / รูปแบบ" value={[w.media_type, td.format].filter(Boolean).join(" · ") || "-"} />
                <Info label="วันที่" value={w.end_date && w.end_date !== w.start_date ? `${formatThaiDate(w.start_date as string, "long")} – ${formatThaiDate(w.end_date as string, "long")}` : formatThaiDate(w.start_date as string | null, "long")} />
                <Info label="จำนวนชั่วโมง" value={`${fmtHours(w.hours as number | null)} ชั่วโมง`} />
                {td.organizer && <Info label="หน่วยงานที่จัด" value={td.organizer} />}
                {td.location && <Info label="สถานที่" value={td.location} />}
                {td.doc_no && <Info label="อ้างถึงหนังสือ/คำสั่ง" value={td.doc_no} />}
                {td.evidence_url && (
                  <div className="flex flex-col">
                    <span className="text-sm text-muted">ลิงก์หลักฐาน</span>
                    <a href={td.evidence_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all font-semibold text-navy-700 hover:underline">{td.evidence_url} <ArrowSquareOut size={16} className="shrink-0" /></a>
                  </div>
                )}
              </>
            ) : research ? (
              <>
                <Info label="ระดับชั้น" value={w.grade_label ?? "-"} />
                <Info label="ชื่องานวิจัย" value={w.title} />
                <Info label="ประเภทงานวิจัย" value={(w.media_type as string | null) ?? "-"} />
                {w.tags && <Info label="คำค้น" value={w.tags as string} />}
                <Info label="บทคัดย่อ" value={(w.abstract as string | null) ?? "-"} />
                {mediaUrl && (
                  <div className="flex flex-col">
                    <span className="text-sm text-muted">ไฟล์จากระบบเดิม (เฉพาะบุคลากร)</span>
                    <a href={mediaUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-navy-700 hover:underline">เปิดไฟล์ <ArrowSquareOut size={16} className="shrink-0" /></a>
                  </div>
                )}
              </>
            ) : media ? (
              <>
                <Info label="ระดับชั้น" value={w.grade_label ?? "-"} />
                <Info label="ชื่อสื่อ" value={w.title} />
                <Info label="ประเภทสื่อ" value={(w.media_type as string | null) ?? "-"} />
                {mediaUrl && (
                  <div className="flex flex-col">
                    <span className="text-sm text-muted">ลิงก์สื่อ</span>
                    <a href={mediaUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all font-semibold text-navy-700 hover:underline">{mediaUrl} <ArrowSquareOut size={16} className="shrink-0" /></a>
                  </div>
                )}
              </>
            ) : (
              <>
                <Info label="รหัสวิชา / ชั้น" value={[w.subject_code, w.grade_label].filter(Boolean).join(" · ") || "-"} />
                <Info label="รายวิชา / หน่วย" value={w.title} />
              </>
            )}
            {w.note && <Info label="หมายเหตุจากครู" value={w.note} />}
            <Info label="วันที่ส่ง" value={w.submitted_at ? formatThaiDateTime(w.submitted_at) : "-"} />
            {owner && status !== "approved" && (
              <Link href={training ? `/training/${id}/edit` : `/work/${id}/edit`} className="mt-1 inline-flex items-center gap-1 self-start text-sm font-semibold text-navy-700 hover:underline"><PencilSimple size={16} /> แก้ไขรายละเอียด</Link>
            )}
          </Card>

          {(review.strength || review.development || review.suggestion) && !reviewer && (
            <Card className="flex flex-col gap-2">
              <SectionTitle>ความเห็นของผู้บริหาร</SectionTitle>
              {review.strength && <Info label="จุดเด่น" value={review.strength} />}
              {review.development && <Info label="จุดที่ควรพัฒนา" value={review.development} />}
              {review.suggestion && <Info label="ข้อเสนอแนะ" value={review.suggestion} />}
              {w.reviewed_at && <p className="text-sm text-muted">{w.reviewed_by_name ?? ""} · {formatThaiDateTime(w.reviewed_at)}</p>}
            </Card>
          )}

          {reviewer && status !== "draft" && (
            <ReviewPanel id={id} kind={kind} status={status} initial={{ strength: review.strength ?? "", development: review.development ?? "", suggestion: review.suggestion ?? "" }} />
          )}

          {(events ?? []).length > 0 && (
            <Card>
              <SectionTitle>ประวัติ</SectionTitle>
              <ol className="flex flex-col gap-2 text-sm">
                {((events ?? []) as EventRow[]).map((e) => (
                  <li key={e.id} className="border-l-2 border-sky-200 pl-3">
                    <span className="font-semibold">{ACTION[e.action] ?? e.action}</span> · {e.actor_name ?? "-"}
                    <div className="text-muted">{formatThaiDateTime(e.created_at)}{e.note ? ` · ${e.note}` : ""}</div>
                  </li>
                ))}
              </ol>
            </Card>
          )}
          {(owner || reviewer) && (status !== "approved" || reviewer) && <OwnerActions id={id} status={status} deleteOnly training={training} />}
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-sm text-muted">{label}</span>
      <span className="whitespace-pre-line">{value}</span>
    </div>
  );
}
