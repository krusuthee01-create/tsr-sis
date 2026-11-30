import Link from "next/link";
import { BookOpenText, ChartBar, GearSix, NotePencil, PaperPlaneTilt, Plus } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { LinkButton } from "@/components/ui";
import { sarabanHelp } from "@/lib/help";
import { inboxArgs, isInboxFilter, parseArchiveParams, type InboxFilter } from "@/lib/saraban/inbox";
import { Inbox, type ArchiveView } from "./inbox";
import type { InboxRow } from "./actions";

export const metadata = { title: "สารบรรณ" };

type Search = { q?: string; f?: string; p?: string; y?: string; m?: string; c?: string };

export default async function SarabanPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  const role = profile?.saraban_role ?? "teacher";
  const canRegister = role === "director" || role === "clerk";
  // ครูเห็น "งานของฉัน" ก่อน บทบาทอื่นเห็นเรื่องที่กำลังดำเนินการ (เรื่องที่จัดเก็บแล้วอยู่ในแฟ้มจัดเก็บ)
  const filter: InboxFilter = isInboxFilter(sp.f) ? sp.f : role === "teacher" ? "todo" : "active";
  const q = (sp.q ?? "").trim().slice(0, 200);
  const offset = Math.max(0, Math.floor(Number(sp.p)) || 0);

  const sb = await supabaseServer();
  let archive: ArchiveView | null = null;
  if (filter === "archive") {
    const a = parseArchiveParams(sp);
    const { data: years } = await sb.rpc("saraban_archive_years");
    const yearList = ((years ?? []) as number[]).map(Number);
    // ไม่ระบุปี: เปิดปีล่าสุดที่มีหนังสือในแฟ้ม ("ทุกปี" = y=0)
    const year = sp.y === "0" ? null : a.year ?? yearList[0] ?? null;
    const { data: counts } = await sb.rpc("saraban_archive_counts", { p_year: year, p_month: a.month });
    archive = {
      years: yearList, year, month: a.month, category: a.category,
      counts: Object.fromEntries(((counts ?? []) as { category: string; n: number }[]).map((c) => [c.category, Number(c.n)])),
    };
  }
  const args = inboxArgs({ q, filter, year: archive?.year ?? null, month: archive?.month ?? null, category: archive?.category ?? null }, offset);
  const { data, error } = args ? await sb.rpc("saraban_list", args) : { data: [], error: null };
  if (error) console.error("saraban_list", error);
  const rows = (data ?? []) as InboxRow[];
  let uncategorized = 0;
  if (canRegister) {
    const { count } = await sb.from("saraban_books").select("id", { count: "exact", head: true }).is("category", null).is("deleted_at", null);
    uncategorized = count ?? 0;
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="สารบรรณ" module="saraban" subtitle="หนังสือรับ" help={sarabanHelp(role)}
        actions={<>
          {canRegister && <LinkButton href="/saraban/new" variant="secondary"><Plus size={20} weight="bold" /> ลงรับหนังสือ</LinkButton>}
          {canRegister && <LinkButton href="/saraban/register" variant="secondary"><BookOpenText size={20} weight="bold" /> ทะเบียนรับ</LinkButton>}
          {canRegister && <LinkButton href="/saraban/stats" variant="secondary"><ChartBar size={20} weight="bold" /> สรุป</LinkButton>}
          <LinkButton href="/saraban/memo/new" variant="secondary"><NotePencil size={20} weight="bold" /> เขียนบันทึกข้อความ</LinkButton>
          <LinkButton href="/saraban/out" variant="secondary"><PaperPlaneTilt size={20} weight="bold" /> หนังสือส่ง / ขอเลข</LinkButton>
          <Link href="/saraban/settings" aria-label="ตั้งค่าสารบรรณ" title="ตั้งค่าสารบรรณ"
            className="flex size-[2.875rem] items-center justify-center rounded-xl bg-white/20 hover:bg-white/30"><GearSix size={24} weight="bold" /></Link>
        </>} />
      <Inbox rows={rows} q={q} filter={filter} offset={offset} isOffice={canRegister} uncategorized={uncategorized} archive={archive}
        error={error ? "โหลดรายการหนังสือไม่สำเร็จ กรุณาลองใหม่" : null} />
    </div>
  );
}
