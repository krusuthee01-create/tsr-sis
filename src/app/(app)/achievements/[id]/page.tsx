import Link from "next/link";
import { notFound } from "next/navigation";
import { Buildings, FilePdf, LinkSimple, PencilSimple } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, LinkButton } from "@/components/ui";
import { formatThaiDate } from "@/lib/thai-date";
import { fullName } from "@/lib/domain";
import { CATEGORIES, LEVELS, PERSON_ROLES, SAR_STANDARDS, STATUS, resultText } from "@/lib/achievements";
import { ReviewPanel } from "./review-panel";
import { ACH_COLS, canReview, peopleOf, signedUrls, type AchRow } from "../data";

export const metadata = { title: "ผลงาน" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bkk = (ts: string) => new Date(new Date(ts).getTime() + 7 * 3600_000).toISOString().slice(0, 10);

export default async function AchievementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const profile = await getProfile();
  const sb = await supabaseServer();
  const { data } = await sb.from("achievements").select(ACH_COLS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const r = data as unknown as AchRow;
  const [reviewer, people, urls] = await Promise.all([canReview(sb), peopleOf(sb, [id]), signedUrls(sb, [...r.photos, r.certificate])]);
  const list = people.get(id) ?? [];
  const mine = r.created_by === profile?.id;
  const canEdit = reviewer || (mine && r.status !== "verified");
  const st = STATUS[r.status] ?? STATUS.submitted;
  const cat = CATEGORIES[r.category] ?? CATEGORIES.other;
  const ids = [r.created_by, r.reviewed_by].filter((x): x is string => Boolean(x));
  const { data: names } = ids.length ? await sb.from("staff").select("id, prefix, first_name, last_name").in("id", ids) : { data: [] };
  const nameOf = (sid: string | null) => {
    const s = (names ?? []).find((n) => n.id === sid);
    return s ? fullName(s) : null;
  };
  const reviewedText = r.reviewed_at ? `${nameOf(r.reviewed_by) ? `โดย ${nameOf(r.reviewed_by)} ` : ""}เมื่อ ${formatThaiDate(bkk(r.reviewed_at))}` : null;
  const result = resultText(r.result, r.result_note);
  const groups = Object.keys(PERSON_ROLES).map((k) => ({ role: k, people: list.filter((p) => p.role === k) })).filter((g) => g.people.length);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title={r.title} module="achievements" back="/achievements" help="achievements"
        subtitle={[result, r.level ? `ระดับ${LEVELS[r.level]?.label}` : "", formatThaiDate(r.award_date)].filter(Boolean).join(" · ")}
        actions={canEdit ? <LinkButton href={`/achievements/${id}/edit`} variant="secondary"><PencilSimple size={20} /> แก้ไข</LinkButton> : undefined} />

      {reviewer && <ReviewPanel id={id} status={r.status} reviewedText={reviewedText} />}
      {!reviewer && r.status === "rejected" && r.review_note && (
        <p className="rounded-xl bg-red-50 p-3 font-medium text-red-900">ส่งคืนให้แก้ไข: {r.review_note}{mine && <> — <Link href={`/achievements/${id}/edit`} className="underline">แก้ไขแล้วส่งใหม่</Link></>}</p>
      )}
      {reviewer && r.status === "rejected" && r.review_note && <p className="rounded-xl bg-red-50 p-3 text-red-900">ส่งคืนแล้ว: {r.review_note}</p>}

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="amber">{cat.label}</Badge>
          {r.for_school && <Badge tone="blue"><Buildings size={14} className="mr-1 inline" />ผลงานโรงเรียน</Badge>}
          <Badge tone={st.tone}>{st.label}</Badge>
          {r.publish && r.status === "verified" && <Badge tone="purple">แสดงในทำเนียบเกียรติยศ</Badge>}
        </div>
        <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {result && <Item k="ผลที่ได้">{result}</Item>}
          {r.level && <Item k="ระดับ">{LEVELS[r.level]?.label}</Item>}
          {r.event_name && <Item k="รายการ">{r.event_name}</Item>}
          {r.organizer && <Item k="ผู้จัด / ผู้มอบ">{r.organizer}</Item>}
          <Item k="วันที่ได้รับ">{formatThaiDate(r.award_date)}</Item>
          <Item k="ปีการศึกษา">{r.term}/{r.year} · ปีงบประมาณ {r.fiscal_year}</Item>
          {nameOf(r.created_by) && <Item k="ผู้บันทึก">{nameOf(r.created_by)}</Item>}
        </dl>
        {r.description && <p className="whitespace-pre-line">{r.description}</p>}
        {r.sar_standards.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-sm">{[...r.sar_standards].sort((a, b) => a.localeCompare(b)).map((s) => <span key={s} className="rounded-full bg-violet-50 px-2.5 py-0.5 font-semibold text-violet-900">{SAR_STANDARDS[s] ?? s}</span>)}</div>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">ผู้ได้รับผลงานและผู้เกี่ยวข้อง</h2>
        {!groups.length && <p className="text-muted">ผลงานของโรงเรียน (ไม่ระบุบุคคล)</p>}
        {groups.map((g) => (
          <div key={g.role}>
            <p className="font-semibold text-muted">{PERSON_ROLES[g.role]}</p>
            <ul className="ml-1 flex flex-col">
              {g.people.map((p, i) => (
                <li key={`${p.name}-${i}`} className="py-0.5">
                  {p.kind === "student" && p.student_id ? <Link href={`/students/${p.student_id}`} className="font-medium text-navy-700 underline">{p.name}</Link>
                    : p.kind === "staff" && p.staff_id ? <Link href={`/achievements/portfolio/${p.staff_id}`} className="font-medium text-navy-700 underline">{p.name}</Link>
                    : <span className="font-medium">{p.name}</span>}
                  <span className="text-sm text-muted"> {p.kind === "student" ? `· นักเรียน${p.class_label ? ` ${p.class_label}` : ""}` : p.kind === "external" ? "· บุคคลภายนอก" : ""}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Card>

      {(r.certificate || r.photos.length > 0 || r.link_url) && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">หลักฐาน</h2>
          <div className="flex flex-wrap gap-2">
            {r.certificate && <a href={urls[r.certificate] ?? r.certificate} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-3 font-semibold text-navy-700"><FilePdf size={22} className="text-red-700" /> เปิดเกียรติบัตร</a>}
            {r.link_url && <a href={r.link_url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-3 font-semibold text-navy-700"><LinkSimple size={22} /> ลิงก์ที่เกี่ยวข้อง</a>}
          </div>
          {r.photos.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {r.photos.map((p) => (
                <a key={p} href={urls[p] ?? p} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urls[p] ?? p} alt={`ภาพประกอบผลงาน ${r.title}`} className="aspect-[4/3] w-full rounded-xl object-cover" />
                </a>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function Item({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex gap-2 py-0.5"><dt className="w-28 shrink-0 text-muted">{k}</dt><dd className="font-medium">{children}</dd></div>;
}
