import { notFound, redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { AchievementForm, type AchFormInit } from "../../achievement-form";
import { ACH_COLS, canReview, peopleOf, signedUrls, staffOptions, type AchRow } from "../../data";

export const metadata = { title: "แก้ไขผลงาน" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditAchievementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const profile = await getProfile();
  if (!profile) redirect("/login");
  const sb = await supabaseServer();
  const { data } = await sb.from("achievements").select(ACH_COLS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const r = data as unknown as AchRow;
  const reviewer = await canReview(sb);
  const canEdit = reviewer || (r.created_by === profile.id && r.status !== "verified");
  if (!canEdit) redirect(`/achievements/${id}`);
  const [staff, people, urls] = await Promise.all([staffOptions(sb), peopleOf(sb, [id]), signedUrls(sb, [...r.photos, r.certificate])]);
  const init: AchFormInit = { ...r, people: people.get(id) ?? [] };
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="แก้ไขผลงาน" module="achievements" back={`/achievements/${id}`} help="achievements" subtitle={r.title} />
      <AchievementForm init={init} staff={staff} fileUrls={urls} canDelete={canEdit} reviewer={reviewer} />
    </div>
  );
}
