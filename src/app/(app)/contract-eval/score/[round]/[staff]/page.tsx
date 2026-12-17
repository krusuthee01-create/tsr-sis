import { notFound, redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, SectionTitle } from "@/components/ui";
import { StaffAvatar } from "@/components/staff-avatar";
import { SELF_STATUS, type SelfData } from "@/lib/contract-eval";
import type { StaffEvidence } from "@/lib/evidence";
import { EvidencePanel } from "@/components/evidence-panel";
import { isCtAdmin, myStaffId, nameOf, thaiDate, type Person, type Round } from "../../../data";
import type { CtFile } from "../../../self/[round]/self-form";
import { ScoreForm, type SlotScore } from "./score-form";

export const metadata = { title: "ให้คะแนน ครูอัตราจ้าง" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ScorePage({ params }: { params: Promise<{ round: string; staff: string }> }) {
  const { round: id, staff: staffId } = await params;
  if (!UUID.test(id) || !UUID.test(staffId)) notFound();
  const [profile, sb] = await Promise.all([getProfile(), supabaseServer()]);
  const me = await myStaffId(sb);
  const admin = isCtAdmin(profile);
  const [{ data: round }, { data: member }, { data: person }, { data: comm }, { data: sc }, { data: files }, { data: res }] = await Promise.all([
    sb.from("ct_rounds").select("id, year, title, start_date, end_date, self_due, status, form").eq("id", id).maybeSingle(),
    sb.from("ct_members").select("self, self_status, submitted_at").eq("round_id", id).eq("staff_id", staffId).maybeSingle(),
    sb.from("staff").select("id, prefix, first_name, last_name, position, photo_file_id").eq("id", staffId).maybeSingle(),
    sb.from("ct_committees").select("slot, member_staff, member:member_staff(prefix, first_name, last_name)").eq("round_id", id).eq("staff_id", staffId).order("slot"),
    sb.from("ct_scores").select("slot, items, total, comment").eq("round_id", id).eq("staff_id", staffId).order("slot"),
    sb.from("ct_files").select("id, file_name, item_key, size").eq("round_id", id).eq("staff_id", staffId).order("created_at"),
    sb.from("ct_results").select("staff_id").eq("round_id", id).eq("staff_id", staffId).maybeSingle(),
  ]);
  const committees = (comm ?? []) as unknown as { slot: number; member_staff: string; member: { prefix: string | null; first_name: string; last_name: string | null } | null }[];
  const mySlot = committees.find((c) => c.member_staff === me)?.slot ?? null;
  if (!round || !member || !person || (!mySlot && !admin) || (round as Round).status === "draft" && !admin) redirect("/contract-eval");
  const r = round as Round;
  const m = member as { self: SelfData; self_status: keyof typeof SELF_STATUS; submitted_at: string | null };
  const { data: ev } = await sb.rpc("staff_evidence", { p_staff: staffId, p_from: r.start_date, p_to: r.end_date });
  const scores: SlotScore[] = ((sc ?? []) as { slot: number; items: Record<string, number>; total: number; comment: string | null }[]).map((s) => ({
    slot: s.slot, items: s.items, total: Number(s.total), comment: s.comment ?? "",
    name: (() => { const c = committees.find((x) => x.slot === s.slot)?.member; return c ? nameOf(c) : `กรรมการคนที่ ${s.slot}`; })(),
  }));
  const p = person as Person;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader title={mySlot ? "ให้คะแนนครูอัตราจ้าง" : "คะแนนของคณะกรรมการ"} module="contract" back={`/contract-eval?y=${r.year}`} help="contract-eval"
        subtitle={`${r.title} · ช่วงประเมิน ${thaiDate(r.start_date)} – ${thaiDate(r.end_date)}`} />
      <Card className="flex flex-wrap items-center gap-3">
        <StaffAvatar person={p} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold">{nameOf(p)}</p>
          <p className="text-sm text-muted">{p.position} · ประเมินตนเอง: {SELF_STATUS[m.self_status]}{m.submitted_at ? ` (${thaiDate(m.submitted_at)})` : ""}</p>
          <p className="text-sm text-muted">กรรมการ: {committees.map((c) => (c.member ? nameOf(c.member) : "-")).join(" · ") || "ยังไม่แต่งตั้ง"}</p>
        </div>
      </Card>
      <Card>
        <SectionTitle>หลักฐานจากระบบ (ช่วงวันที่ของรอบ)</SectionTitle>
        <EvidencePanel data={(ev as StaffEvidence | null) ?? null} grouped={false} />
      </Card>
      <ScoreForm roundId={r.id} staffId={staffId} form={r.form} self={m.self ?? {}} selfSubmitted={m.self_status === "submitted"}
        files={(files ?? []) as CtFile[]} mySlot={mySlot} scores={scores} published={Boolean(res)} />
    </div>
  );
}
