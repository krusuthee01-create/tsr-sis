import { notFound, redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { PlcForm, type PlcFormInit } from "../../plc-form";
import { PLC_COLS, canManagePlc, formData, prevRecord, signedUrls } from "../../data";

export const metadata = { title: "แก้ไขบันทึก PLC" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditPlcPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const profile = await getProfile();
  if (!profile) redirect("/login");
  const sb = await supabaseServer();
  const { data } = await sb.from("plc_records").select(PLC_COLS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const rec = data as unknown as PlcFormInit & { created_by: string | null; status: string };
  const manager = await canManagePlc(sb);
  const canEdit = manager || (rec.created_by === profile.id && rec.status !== "certified");
  if (!canEdit) redirect(`/plc/${id}`);
  const [{ staff, supervisions, recent }, prev, mem, urls] = await Promise.all([
    formData(sb, profile.id),
    prevRecord(sb, rec.prev_id),
    sb.from("plc_members").select("staff_id, name, role").eq("plc_id", id).order("seq"),
    signedUrls(sb, [...(rec.photos ?? []), rec.plan_file]),
  ]);
  const init: PlcFormInit = { ...rec, plan_check: (rec.plan_check ?? {}) as Record<string, string>, members: (mem.data ?? []) as PlcFormInit["members"] };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="แก้ไขบันทึก PLC" module="plc" back={`/plc/${id}`} help="plc" subtitle={rec.title} />
      <PlcForm init={init} staff={staff} supervisions={supervisions} prev={prev} recent={recent} fileUrls={urls} canDelete={canEdit} />
    </div>
  );
}
