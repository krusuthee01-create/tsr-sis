// กล่อง "งานที่รอท่าน" บนหน้าแรกของ ผอ.: รวมแผนฯ/บันทึกหลังสอน/สื่อ/วิจัย/รายงานพัฒนาตนเองรอตรวจ คำขอไฟล์วิจัย หนังสือรอพิจารณา และงานที่ครูติดปัญหา/เลยกำหนด
import Link from "next/link";
import { Books, CaretRight, Certificate, ChalkboardTeacher, CheckCircle, ClipboardText, DownloadSimple, EnvelopeSimple, Exam, FileText, NotePencil, UserCheck, Warning } from "@phosphor-icons/react/dist/ssr";
import { supabaseServer } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import { StaffAvatar } from "@/components/staff-avatar";
import { WORK_KINDS, type WorkKind } from "@/lib/work";

type Waiting = { key: string; href: string; title: string; detail: string; since: string; icon: React.ReactNode };

/** วันที่ (เวลาไทย) ของ timestamp */
const bkkDate = (ts: string) => new Date(ts).toLocaleDateString("sv-SE", { timeZone: "Asia/Bangkok" });
const daysBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));
const waitedText = (d: number) => (d === 0 ? "ส่งวันนี้" : `รอมา ${d} วัน`);

export async function DirectorInbox({ today }: { today: string }) {
  const sb = await supabaseServer();
  const { data: meId } = await sb.rpc("my_staff_id");
  const [{ data: work }, { data: books }, { data: tasks }, { data: reqs }, { data: supQueue }, { data: supMine }] = await Promise.all([
    sb.from("work_submissions")
      .select("id, kind, title, submitted_at, staff:staff!work_submissions_staff_id_fkey(id, prefix, first_name, last_name, photo_file_id)")
      .eq("status", "pending").order("submitted_at", { ascending: true }).limit(500),
    sb.rpc("saraban_list", { p_q: null, p_filter: "todo", p_offset: 0, p_year: null, p_month: null, p_category: null }),
    sb.from("task_assignees").select("status, tasks!inner(due_date, cancelled)").neq("status", "done").eq("tasks.cancelled", false),
    sb.from("research_requests").select("created_at").eq("status", "pending").order("created_at").limit(200),
    sb.from("supervision_bookings").select("created_at").eq("status", "pending").order("created_at").limit(200),
    // ผอ. เป็นผู้นิเทศเอง: เอกสารรอตรวจ + ถึงวันนิเทศแล้วแต่ยังไม่ประกาศผล
    sb.from("supervision_bookings").select("doc_status, obs_date, updated_at").eq("supervisor_id", meId ?? "").eq("status", "confirmed").limit(200),
  ]);
  const ct = await contractEvalTodo(sb, typeof meId === "string" ? meId : null);
  const supQ = (supQueue ?? []) as { created_at: string }[];
  const supTodo = ((supMine ?? []) as { doc_status: string | null; obs_date: string }[]).filter((b) => b.doc_status === "pending" || b.obs_date <= today);

  type W = { id: string; kind: WorkKind; title: string; submitted_at: string | null; staff: { id: string; prefix: string | null; first_name: string; last_name: string; photo_file_id: string | null } | null };
  type B = { id: string; year: number; receive_no: number; subject: string; from_org: string; urgency: number; received_at: string; total: number };
  const pending = (work ?? []) as unknown as W[];
  const bookRows = (books ?? []) as unknown as B[];
  const bookTotal = Number(bookRows[0]?.total ?? 0);
  let late = 0, blocked = 0;
  for (const r of (tasks ?? []) as unknown as { status: string; tasks: { due_date: string | null } }[]) {
    if (r.status === "blocked") blocked++;
    else if (r.tasks.due_date && r.tasks.due_date < today) late++;
  }

  const byKind = (k: WorkKind) => pending.filter((w) => w.kind === k);
  const oldestDays = (ts: string | null | undefined) => (ts ? daysBetween(bkkDate(ts), today) : null);
  const media = byKind("teaching_media");
  const research = byKind("research");
  const reqRows = (reqs ?? []) as { created_at: string }[];
  const tiles = [
    { href: "/work?t=queue&k=lesson_plan", icon: FileText, label: "แผนฯ รอตรวจ", n: byKind("lesson_plan").length, old: oldestDays(byKind("lesson_plan")[0]?.submitted_at) },
    { href: "/work?t=queue&k=post_teaching", icon: NotePencil, label: "บันทึกหลังสอนรอตรวจ", n: byKind("post_teaching").length, old: oldestDays(byKind("post_teaching")[0]?.submitted_at) },
    { href: "/work?t=queue&k=teaching_media", icon: Books, label: "สื่อการเรียนรู้รอตรวจ", n: media.length, old: oldestDays(media[0]?.submitted_at) },
    { href: "/work?t=queue&k=research", icon: Exam, label: "งานวิจัยรอตรวจ", n: research.length, old: oldestDays(research[0]?.submitted_at) },
    { href: "/training?t=queue", icon: Certificate, label: "รายงานพัฒนาตนเองรอตรวจ", n: byKind("training").length, old: oldestDays(byKind("training")[0]?.submitted_at) },
    { href: "/supervision?t=manage&s=queue", icon: ChalkboardTeacher, label: "การจองนิเทศรออนุมัติ", n: supQ.length, old: oldestDays(supQ[0]?.created_at) },
    { href: "/supervision?t=assigned", icon: ChalkboardTeacher, label: "นิเทศ: รอตรวจ / รอประเมิน", n: supTodo.length, old: null },
    { href: "/work/requests", icon: DownloadSimple, label: "คำขอดาวน์โหลดวิจัย", n: reqRows.length, old: oldestDays(reqRows[0]?.created_at) },
    { href: "/saraban?f=todo", icon: EnvelopeSimple, label: "หนังสือรอพิจารณา", n: bookTotal, old: oldestDays(bookRows.reduce<string | null>((m, b) => (!m || b.received_at < m ? b.received_at : m), null)) },
    { href: "/tasks", icon: ClipboardText, label: "งานติดปัญหา / เลยกำหนด", n: late + blocked, old: null },
    ...(ct ? [
      { href: "/contract-eval", icon: UserCheck, label: "ครูอัตราจ้าง: รอท่านให้คะแนน", n: ct.toScore, old: null },
      { href: "/contract-eval", icon: UserCheck, label: "ครูอัตราจ้าง: รอประกาศผล", n: ct.toPublish, old: null },
    ] : []),
  ];
  const total = tiles.reduce((s, t) => s + t.n, 0);

  // รายการที่รอนานที่สุด (แผนฯ/บันทึก และหนังสือ) — หนังสือด่วนขึ้นก่อน
  const list: (Waiting & { urgent: boolean })[] = [
    ...bookRows.map((b) => ({
      key: `b${b.id}`, href: `/saraban/book/${b.id}`, urgent: b.urgency > 0, since: b.received_at,
      title: b.subject, detail: `หนังสือรับ ${b.receive_no}/${b.year} · ${b.from_org}`,
      icon: <EnvelopeSimple size={24} weight="duotone" className="shrink-0 text-red-700" />,
    })),
    ...pending.filter((w) => w.submitted_at).map((w) => ({
      key: `w${w.id}`, href: `/work/${w.id}`, urgent: false, since: w.submitted_at!,
      title: w.title, detail: `${WORK_KINDS[w.kind]?.label ?? "งาน"} · ${w.staff ? `${w.staff.prefix ?? ""}${w.staff.first_name} ${w.staff.last_name}` : ""}`,
      icon: w.staff ? <StaffAvatar person={w.staff} size="sm" /> : <FileText size={24} weight="duotone" className="shrink-0 text-blue-700" />,
    })),
  ].sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.since.localeCompare(b.since)).slice(0, 5);

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-display text-lg font-semibold">งานที่รอท่าน</h2>
        <p className="text-sm text-slate-600">{total ? `รวม ${total} รายการ` : "ไม่มีงานค้าง"}</p>
      </div>

      <ul className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {tiles.map((t) => {
          const Icon = t.icon;
          const hot = t.n > 0;
          return (
            <li key={t.href}>
              <Link href={t.href}
                className={`flex h-full min-h-24 flex-col rounded-2xl px-3 py-2.5 transition-colors ${hot ? "bg-amber-50 text-amber-950 ring-1 ring-amber-200 hover:bg-amber-100" : "bg-slate-50 text-slate-700 hover:bg-slate-100"}`}>
                <span className="flex items-center justify-between">
                  <span className="font-display text-3xl font-bold leading-tight">{t.n}</span>
                  <Icon size={26} weight="duotone" className={hot ? "text-amber-700" : "text-slate-400"} aria-hidden />
                </span>
                <span className="text-sm font-semibold">{t.label}</span>
                <span className="text-xs">
                  {!hot ? "ไม่มีค้าง" : t.old ? `เก่าสุดรอ ${t.old} วัน` : "แตะเพื่อดู"}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      {late + blocked > 0 && (
        <Link href="/tasks" className="mt-3 flex items-center gap-2 rounded-2xl bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-800 hover:bg-red-100">
          <Warning size={20} weight="duotone" className="shrink-0" aria-hidden />
          <span className="flex-1">{[late && `งานเลยกำหนด ${late} รายการ`, blocked && `ครูแจ้งติดปัญหา ${blocked} รายการ`].filter(Boolean).join(" · ")}</span>
          <CaretRight size={18} className="shrink-0" aria-hidden />
        </Link>
      )}

      {list.length > 0 && (
        <>
          <h3 className="mb-2 mt-4 text-sm font-semibold text-slate-600">รอนานที่สุด</h3>
          <ul className="flex flex-col gap-2">
            {list.map((w) => {
              const d = daysBetween(bkkDate(w.since), today);
              return (
                <li key={w.key}>
                  <Link href={w.href} className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2.5 hover:bg-slate-50">
                    {w.icon}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{w.urgent && <span className="mr-1 rounded bg-red-100 px-1.5 text-xs font-bold text-red-800">ด่วน</span>}{w.title}</span>
                      <span className="block truncate text-sm text-slate-600">{w.detail}</span>
                    </span>
                    <span className={`shrink-0 text-sm font-semibold ${d >= 3 ? "text-red-700" : "text-slate-600"}`}>{waitedText(d)}</span>
                    <CaretRight size={18} className="shrink-0 text-slate-400" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {total === 0 && (
        <p className="mt-3 flex items-center gap-2 text-sm text-green-800"><CheckCircle size={20} weight="duotone" aria-hidden /> ตรวจและพิจารณาครบทุกเรื่องแล้ว</p>
      )}
    </Card>
  );
}

/** ประเมินครูอัตราจ้าง (รอบล่าสุดที่เปิดแล้ว): ครูที่ส่งแล้วแต่ท่านยังไม่ให้คะแนน · ครูที่กรรมการให้คะแนนครบแต่ยังไม่ประกาศ */
async function contractEvalTodo(sb: Awaited<ReturnType<typeof supabaseServer>>, me: string | null) {
  const { data: round } = await sb.from("ct_rounds").select("id").neq("status", "draft").order("year", { ascending: false }).limit(1).maybeSingle();
  if (!round) return null;
  const [{ data: mem }, { data: comm }, { data: sc }, { data: res }] = await Promise.all([
    sb.from("ct_members").select("staff_id, self_status").eq("round_id", round.id),
    sb.from("ct_committees").select("staff_id, slot, member_staff").eq("round_id", round.id),
    sb.from("ct_scores").select("staff_id, slot").eq("round_id", round.id),
    sb.from("ct_results").select("staff_id").eq("round_id", round.id),
  ]);
  const committees = (comm ?? []) as { staff_id: string; slot: number; member_staff: string }[];
  const scored = new Set(((sc ?? []) as { staff_id: string; slot: number }[]).map((s) => `${s.staff_id}:${s.slot}`));
  const published = new Set(((res ?? []) as { staff_id: string }[]).map((r) => r.staff_id));
  const members = (mem ?? []) as { staff_id: string; self_status: string }[];
  const toScore = members.filter((m) => m.self_status === "submitted" && !published.has(m.staff_id)
    && committees.some((c) => c.staff_id === m.staff_id && c.member_staff === me && !scored.has(`${c.staff_id}:${c.slot}`))).length;
  const toPublish = members.filter((m) => {
    const cs = committees.filter((c) => c.staff_id === m.staff_id);
    return !published.has(m.staff_id) && cs.length > 0 && cs.every((c) => scored.has(`${c.staff_id}:${c.slot}`));
  }).length;
  return { toScore, toPublish };
}
