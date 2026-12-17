import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, SectionTitle } from "@/components/ui";
import type { Evidence as EvidenceData, SelfData } from "@/lib/contract-eval";
import { myStaffId, thaiDate, type Round } from "../../data";
import { Evidence } from "../../evidence";
import { SelfForm, type CtFile } from "./self-form";

export const metadata = { title: "ประเมินตนเอง ครูอัตราจ้าง" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SelfPage({ params }: { params: Promise<{ round: string }> }) {
  const { round: id } = await params;
  if (!UUID.test(id)) notFound();
  const sb = await supabaseServer();
  const me = await myStaffId(sb);
  if (!me) redirect("/contract-eval");
  const [{ data: round }, { data: member }, { data: files }, { data: ev }] = await Promise.all([
    sb.from("ct_rounds").select("id, year, title, start_date, end_date, self_due, status, form").eq("id", id).maybeSingle(),
    sb.from("ct_members").select("self, self_status, submitted_at, return_note").eq("round_id", id).eq("staff_id", me).maybeSingle(),
    sb.from("ct_files").select("id, file_name, item_key, size").eq("round_id", id).eq("staff_id", me).order("created_at"),
    sb.rpc("ct_evidence", { p_round: id, p_staff: me }),
  ]);
  if (!round || !member || (round as Round).status === "draft") redirect("/contract-eval");
  const r = round as Round;
  const m = member as { self: SelfData; self_status: "draft" | "submitted" | "returned"; submitted_at: string | null; return_note: string | null };
  const readOnly = m.self_status === "submitted" || r.status !== "open";

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="ประเมินตนเอง" module="contract" back={`/contract-eval?y=${r.year}`} help="contract-eval"
        subtitle={`${r.title} · ช่วงประเมิน ${thaiDate(r.start_date)} – ${thaiDate(r.end_date)}${r.self_due ? ` · ส่งภายใน ${thaiDate(r.self_due)}` : ""}`} />
      <Card>
        <SectionTitle>หลักฐานจากระบบ (ช่วงวันที่ของรอบ)</SectionTitle>
        <Evidence data={(ev as EvidenceData | null) ?? null} />
        <p className="mt-2 text-xs text-muted">ตัวเลขเหล่านี้กรรมการเห็นด้วย ไม่ต้องแนบซ้ำ</p>
      </Card>
      <SelfForm roundId={r.id} form={r.form} initial={m.self ?? {}} status={m.self_status} submittedAt={m.submitted_at}
        returnNote={m.return_note} readOnly={readOnly} roundOpen={r.status === "open"} files={(files ?? []) as CtFile[]} />
    </div>
  );
}
