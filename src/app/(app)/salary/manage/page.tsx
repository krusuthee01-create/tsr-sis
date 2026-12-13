import Link from "next/link";
import { redirect } from "next/navigation";
import { CaretRight, FileArrowUp, Table } from "@phosphor-icons/react/dist/ssr";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState, LinkButton, SectionTitle } from "@/components/ui";
import { todayISO } from "@/lib/thai-date";
import { baht, roundLabel, thaiLongDate } from "@/lib/salary";
import { canManage, ROUND_COLS, sortRounds, type RoundRow } from "../data";
import { NewRoundForm } from "./round-form";

export const metadata = { title: "จัดการผลเลื่อนเงินเดือน" };

function fiscalYearToday(): number {
  const [y, m] = todayISO().split("-").map(Number);
  return y + 543 + (m >= 10 ? 1 : 0);
}

export default async function ManagePage() {
  const sb = await supabaseServer();
  if (!(await canManage(sb))) redirect("/salary");
  const [{ data: rs }, { data: res }, { data: acks }] = await Promise.all([
    sb.from("salary_rounds").select(ROUND_COLS).limit(200),
    sb.from("salary_results").select("round_id, inc_amount").limit(20000),
    sb.from("salary_acks").select("round_id").limit(20000),
  ]);
  const rounds = sortRounds((rs ?? []) as RoundRow[]);
  const stat = new Map<string, { n: number; inc: number; ack: number }>();
  for (const r of (res ?? []) as { round_id: string; inc_amount: number }[]) {
    const s = stat.get(r.round_id) ?? { n: 0, inc: 0, ack: 0 };
    s.n++; s.inc += Number(r.inc_amount);
    stat.set(r.round_id, s);
  }
  for (const a of (acks ?? []) as { round_id: string }[]) {
    const s = stat.get(a.round_id);
    if (s) s.ack++;
  }
  const fy = fiscalYearToday();

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="จัดการผลเลื่อนเงินเดือน" subtitle="เฉพาะผู้อำนวยการและงานบุคคล" module="salary" back="/salary" help="salary"
        actions={<>
          <LinkButton href="/salary/manage/bases" variant="secondary"><Table size={20} weight="duotone" /> ฐานในการคำนวณ</LinkButton>
          <LinkButton href="/salary/manage/import" variant="secondary"><FileArrowUp size={20} weight="duotone" /> นำเข้าจากระบบเดิม</LinkButton>
        </>} />

      <Card className="mb-4">
        <SectionTitle>สร้างรอบใหม่</SectionTitle>
        <NewRoundForm defaultYear={fy} taken={rounds.map((r) => `${r.fiscal_year}-${r.round}`)} />
      </Card>

      {rounds.length ? (
        <div className="space-y-2">
          {rounds.map((r) => {
            const s = stat.get(r.id) ?? { n: 0, inc: 0, ack: 0 };
            return (
              <Link key={r.id} href={`/salary/manage/${r.id}`}
                className="flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] bg-white px-4 py-3 shadow-[0_2px_12px_rgba(30,58,138,0.07)] hover:bg-slate-50 md:px-5">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-semibold">{roundLabel(r.fiscal_year, r.round)}</p>
                  <p className="text-sm text-muted">
                    {s.n} คน · เงินที่ได้เลื่อนรวม {baht(s.inc)} บาท{r.order_no ? ` · คำสั่งที่ ${r.order_no}` : ""}
                  </p>
                </div>
                {r.status === "published" ? (
                  <div className="text-right">
                    <Badge tone="green">ประกาศแล้ว {r.published_at ? thaiLongDate(r.published_at.slice(0, 10)) : ""}</Badge>
                    <p className="mt-1 text-sm text-muted">รับทราบ {s.ack}/{s.n}</p>
                  </div>
                ) : <Badge tone="amber">ร่าง ยังไม่ประกาศ</Badge>}
                <CaretRight size={22} className="text-slate-400" />
              </Link>
            );
          })}
        </div>
      ) : (
        <EmptyState title="ยังไม่มีรอบการเลื่อนเงินเดือน">สร้างรอบแรกด้านบน หรือนำเข้าผลย้อนหลังจากระบบเดิม</EmptyState>
      )}
    </div>
  );
}
