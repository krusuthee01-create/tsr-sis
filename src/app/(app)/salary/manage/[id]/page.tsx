import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName } from "@/lib/domain";
import { roundLabel } from "@/lib/salary";
import { canManage, loadBases, RESULT_COLS, ROUND_COLS, toResult, type RoundRow } from "../../data";
import { RoundEditor, type StaffOpt } from "./editor";

export const metadata = { title: "ผลเลื่อนเงินเดือนรายรอบ" };

type StaffRow = { id: string; prefix: string | null; first_name: string; last_name: string | null; position: string | null; academic_rank: string | null; active: boolean };

export default async function RoundPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sb = await supabaseServer();
  if (!(await canManage(sb))) redirect("/salary");
  const { data: round } = await sb.from("salary_rounds").select(ROUND_COLS).eq("id", id).maybeSingle();
  if (!round) notFound();
  const r = round as RoundRow;

  // รอบก่อนหน้า (ตามลำดับเวลา) → ใช้เงินเดือนใหม่ของรอบนั้นเป็นเงินเดือนเดิมของรอบนี้
  const { data: prevRounds } = await sb.from("salary_rounds").select("id, fiscal_year, round")
    .or(`fiscal_year.lt.${r.fiscal_year},and(fiscal_year.eq.${r.fiscal_year},round.lt.${r.round})`)
    .order("fiscal_year", { ascending: false }).order("round", { ascending: false }).limit(1);
  const prevId = (prevRounds?.[0] as { id: string } | undefined)?.id;

  const [bases, { data: res }, { data: prev }, { data: acks }, { data: staff }] = await Promise.all([
    loadBases(sb),
    sb.from("salary_results").select(RESULT_COLS).eq("round_id", id),
    prevId ? sb.from("salary_results").select("staff_id, new_salary").eq("round_id", prevId) : Promise.resolve({ data: [] }),
    sb.from("salary_acks").select("staff_id, acknowledged_at").eq("round_id", id),
    sb.from("staff").select("id, prefix, first_name, last_name, position, academic_rank, active").eq("approved", true).order("first_name"),
  ]);

  const staffOpts: StaffOpt[] = ((staff ?? []) as StaffRow[]).map((s) => ({
    id: s.id, name: fullName(s), position: s.position, academic_rank: s.academic_rank, active: s.active,
  }));

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title={roundLabel(r.fiscal_year, r.round)} subtitle={r.status === "published" ? "ประกาศผลแล้ว — ครูเห็นผลของตนเอง" : "ร่าง — ครูยังไม่เห็น"}
        module="salary" back="/salary/manage" help="salary" />
      <RoundEditor
        round={r}
        bases={bases}
        staff={staffOpts}
        initial={((res ?? []) as Record<string, unknown>[]).map(toResult)}
        prevSalary={Object.fromEntries(((prev ?? []) as { staff_id: string; new_salary: number }[]).map((p) => [p.staff_id, Number(p.new_salary)]))}
        acks={Object.fromEntries(((acks ?? []) as { staff_id: string; acknowledged_at: string }[]).map((a) => [a.staff_id, a.acknowledged_at]))}
      />
    </div>
  );
}
