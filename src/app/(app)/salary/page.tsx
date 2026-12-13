import { Coins, GearSix } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { EmptyState, LinkButton } from "@/components/ui";
import { pickBase, rawIncrement } from "@/lib/salary";
import { canManage, loadBases, RESULT_COLS, ROUND_COLS, sortRounds, toResult, type RoundRow } from "./data";
import { MyResult, type MyRound } from "./my-result";

export const metadata = { title: "แจ้งผลการเลื่อนเงินเดือน" };

export default async function SalaryPage() {
  const [profile, sb] = await Promise.all([getProfile(), supabaseServer()]);
  const me = profile?.id ?? "";
  const [manager, bases, { data: res }, { data: acks }] = await Promise.all([
    canManage(sb), loadBases(sb),
    sb.from("salary_results").select(RESULT_COLS).eq("staff_id", me),
    sb.from("salary_acks").select("round_id, acknowledged_at").eq("staff_id", me),
  ]);
  const results = ((res ?? []) as Record<string, unknown>[]).map(toResult);
  // ผู้จัดทำอ่านผลของรอบที่ยังไม่ประกาศได้ด้วย → หน้านี้แสดงเฉพาะรอบที่ประกาศแล้ว เหมือนครูทุกคน
  const { data: rs } = results.length
    ? await sb.from("salary_rounds").select(ROUND_COLS).in("id", results.map((r) => r.round_id)).eq("status", "published")
    : { data: [] };
  const rounds = new Map(((rs ?? []) as RoundRow[]).map((r) => [r.id, r]));
  const ackMap = new Map(((acks ?? []) as { round_id: string; acknowledged_at: string }[]).map((a) => [a.round_id, a.acknowledged_at]));
  const baseMap = new Map(bases.map((b) => [b.rank, b]));

  const mine: MyRound[] = sortRounds(results.filter((r) => rounds.has(r.round_id)).map((r) => {
    const rd = rounds.get(r.round_id)!;
    const b = r.rank ? baseMap.get(r.rank) : undefined;
    const band = b && r.base_salary != null ? (pickBase(b, r.old_salary).base === r.base_salary ? pickBase(b, r.old_salary).band : null) : null;
    return {
      round_id: r.round_id, fiscal_year: rd.fiscal_year, round: rd.round, effective_date: rd.effective_date,
      rank: r.rank, band, old_salary: r.old_salary, base_salary: r.base_salary,
      raw: r.base_salary != null ? rawIncrement(r.base_salary, r.percent) : null,
      percent: r.percent, inc_amount: r.inc_amount, new_salary: r.new_salary, special_pay: r.special_pay,
      result: r.result, note: r.note, acknowledged_at: ackMap.get(r.round_id) ?? null,
    };
  }));

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="แจ้งผลการเลื่อนเงินเดือน" subtitle="ผลของท่านเท่านั้น ผู้อื่นไม่เห็น" module="salary" help="salary"
        actions={manager ? <LinkButton href="/salary/manage" variant="secondary"><GearSix size={20} weight="duotone" /> จัดการผลเลื่อนเงินเดือน</LinkButton> : undefined} />
      {mine.length ? (
        <MyResult latest={mine[0]} history={mine} />
      ) : (
        <EmptyState icon={<Coins size={48} weight="duotone" />} title="ยังไม่มีผลการเลื่อนเงินเดือนของท่าน">
          ระบบนี้สำหรับข้าราชการครู ผลจะแสดงที่นี่เมื่องานบุคคลประกาศผลแต่ละรอบ (1 เมษายน และ 1 ตุลาคม)
        </EmptyState>
      )}
    </div>
  );
}
