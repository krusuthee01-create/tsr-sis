import Link from "next/link";
import { Suspense } from "react";
import { CheckCircle, Drop, Tooth, ClipboardText, Warning, CaretRight, Chalkboard, GearSix, Scales, HandHeart } from "@phosphor-icons/react/dist/ssr";
import { can, getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { formatThaiDate, todayISO, addDays, formatTime } from "@/lib/thai-date";
import { classroomName, fullName, shortPrefix } from "@/lib/domain";
import { Card, Badge, SectionTitle, LinkButton } from "@/components/ui";
import { HelpButton } from "@/components/help";
import { EVENT_KIND } from "@/lib/tasks";
import { CalendarCheck, Coins, MapPin } from "@phosphor-icons/react/dist/ssr";
import { DirectorInbox } from "./director-inbox";
import { withBase } from "@/lib/base-path";
import { EditableAvatar } from "@/components/staff-photo-editor";
import { PhotoPrompt } from "./photo-prompt";

type Progress = {
  classroom_id: number; grade: string; room: number; students: number;
  line_at: string | null; milk_at: string | null; brush_at: string | null;
  present: number; late: number; leave: number; absent: number; homeroom: string | null;
};

export default async function HomePage() {
  // profile/settings ถูกดึงไว้แล้วใน layout (cache ต่อคำขอ) — หัวหน้าแสดงทันที ส่วนที่ต้องดึงข้อมูลเพิ่มทยอยแสดงทีละกล่อง
  const [profile, settings] = await Promise.all([getProfile(), getSettings()]);
  const today = todayISO();
  const isDirector = profile?.saraban_role === "director";
  const myRooms = profile?.homerooms ?? [];
  const firstName = profile ? `${shortPrefix(profile.prefix)}${profile.first_name}` : "";
  const staffId = profile?.id ?? "";

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="no-print relative overflow-hidden rounded-[1.5rem] bg-navy-700 px-5 pb-6 pt-5 text-white">
        <div className="absolute -right-16 -top-20 size-56 rounded-full bg-sky-brand/30" aria-hidden />
        <div className="relative flex items-center gap-4">
          {profile && <EditableAvatar person={profile} size="xl" self ring compact />}
          <div className="min-w-0 flex-1">
            <p className="text-sm text-sky-200">{formatThaiDate(today, "weekday")}{settings?.current_year ? ` · ปีการศึกษา ${settings.current_year}` : ""}</p>
            <h1 className="text-2xl font-semibold">สวัสดี {firstName}</h1>
            <p className="mt-1 text-sky-100">
              {myRooms.length ? `ครูที่ปรึกษา ${myRooms.map((r) => classroomName(r)).join(", ")}` : "ยินดีต้อนรับสู่ระบบสารสนเทศนักเรียน"}
            </p>
          </div>
          <div className="self-start"><HelpButton topic="home" tone="dark" /></div>
        </div>
      </div>

      {profile && !profile.photo_file_id && <PhotoPrompt person={profile} />}

      {isDirector && <Suspense fallback={<BoxSkeleton />}><SoftDirectorInbox today={today} /></Suspense>}

      <Suspense fallback={<BoxSkeleton tall />}>
        <SoftHomeToday today={today} />
      </Suspense>

      <Suspense fallback={null}><SoftSchedule staffId={staffId} today={today} /></Suspense>
      <Suspense fallback={null}><SoftWorkAlerts staffId={staffId} today={today} /></Suspense>
      <Suspense fallback={null}><SoftSalaryAck staffId={staffId} /></Suspense>

      <Suspense fallback={null}><SoftStudentAlerts today={today} /></Suspense>
    </div>
  );
}

/** ห่อกล่องบนหน้าแรก: ถ้ากล่องใดดึงข้อมูลไม่สำเร็จ ซ่อนกล่องนั้น (หรือแสดง fallback) แทนการล่มทั้งหน้า */
function soft<P extends object>(name: string, C: (p: P) => Promise<React.ReactNode>, onError: React.ReactNode = null) {
  return async function Soft(p: P) {
    try {
      return await C(p);
    } catch (e) {
      console.error(`home:${name}`, e);
      return onError;
    }
  };
}

function BoxSkeleton({ tall = false }: { tall?: boolean }) {
  return <div className={`animate-pulse rounded-[var(--radius-card)] bg-slate-200/70 ${tall ? "h-44" : "h-24"}`} aria-hidden />;
}

const LoadFailed = (
  <Card className="flex flex-wrap items-center gap-3 bg-amber-50">
    <Warning size={28} weight="duotone" className="text-amber-700" />
    <p className="flex-1 text-amber-950">โหลดข้อมูลงานวันนี้ไม่สำเร็จ (สัญญาณหรือเซิร์ฟเวอร์ช้าชั่วคราว)</p>
    <a href={withBase("/")} className="min-h-11 rounded-xl bg-navy-700 px-4 py-2.5 font-semibold text-white">โหลดใหม่</a>
  </Card>
);

/** งานวันนี้ของห้องที่เป็นครูที่ปรึกษา + การชั่งน้ำหนัก + ภาพรวมทุกห้อง (ผู้บริหาร) */
async function HomeToday({ today }: { today: string }) {
  const sb = await supabaseServer();
  const [profile, settings] = await Promise.all([getProfile(), getSettings()]);
  const isLeader = can(profile, "admin", "executive");
  const isDirector = profile?.saraban_role === "director";
  const [{ data: schoolDay }, { data: progressData }, { data: openRound }] = await Promise.all([
    sb.rpc("is_school_day", { p_date: today }),
    sb.rpc("daily_progress", { p_date: today }),
    sb.from("measurement_rounds").select("id, name, end_date").lte("start_date", today).gte("end_date", today).limit(1).maybeSingle(),
  ]);
  const progress = (progressData ?? []) as Progress[];
  const myRooms = (profile?.homerooms ?? []).map((h) => ({ ...h, p: progress.find((p) => p.classroom_id === h.classroom_id) }));
  const measured = new Map<number, number>();
  if (openRound && myRooms.length) {
    const { data: m } = await sb.from("measurements").select("classroom_id").eq("round_id", openRound.id).in("classroom_id", myRooms.map((r) => r.classroom_id));
    for (const r of m ?? []) measured.set(r.classroom_id, (measured.get(r.classroom_id) ?? 0) + 1);
  }

  return (
    <>
      {can(profile, "admin") && (!settings?.current_year || schoolDay === null) && (
        <Card className="flex items-center gap-3 border-2 border-amber-300 bg-amber-50">
          <GearSix size={32} weight="duotone" className="text-amber-700" />
          <p className="flex-1 font-medium text-amber-950">ยังตั้งค่าระบบไม่ครบ (ปีการศึกษา ภาคเรียน) ครูจะยังเช็กชื่อไม่ได้</p>
          <LinkButton href="/settings" variant="primary">ไปตั้งค่า</LinkButton>
        </Card>
      )}

      {!schoolDay && (
        <Card className="bg-sky-50 text-sky-950">วันนี้ไม่ใช่วันเรียนตามปฏิทินของโรงเรียน (เสาร์-อาทิตย์ วันหยุด หรือนอกภาคเรียน)</Card>
      )}

      {myRooms.map((r) => <TodayCard key={r.classroom_id} room={r} p={r.p} schoolDay={!!schoolDay} />)}

      {openRound && myRooms.map((r) => {
        const left = (r.p?.students ?? 0) - (measured.get(r.classroom_id) ?? 0);
        return left > 0 && (
          <Link key={`n${r.classroom_id}`} href={`/nutrition?r=${openRound.id}&c=${r.classroom_id}`}
            className="flex items-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-orange-300 bg-white p-4 hover:bg-orange-50">
            <Scales size={36} weight="duotone" className="shrink-0 text-orange-600" />
            <span className="flex-1">
              <span className="block font-semibold">ชั่งน้ำหนัก/วัดส่วนสูง {openRound.name} · {classroomName(r)}</span>
              <span className="text-sm text-orange-900">เหลือ {left} คน · ภายใน {formatThaiDate(openRound.end_date)}</span>
            </span>
            <CaretRight size={20} className="text-orange-700" />
          </Link>
        );
      })}

      {!myRooms.length && !isLeader && !isDirector && (
        <Card className="flex flex-wrap items-center gap-3">
          <Chalkboard size={32} weight="duotone" className="shrink-0 text-sky-600" aria-hidden />
          <div className="min-w-0 flex-1 basis-48">
            <p className="font-semibold">ท่านยังไม่ได้เป็นครูที่ปรึกษาของห้องใด</p>
            <p className="text-sm text-muted">ถ้าเป็นครูที่ปรึกษา แจ้งผู้ดูแลระบบให้กำหนดห้องที่หน้า &ldquo;ห้องเรียน&rdquo;</p>
          </div>
          <LinkButton href="/attendance/subject" variant="secondary" className="ml-auto">เช็กชื่อประจำวิชา</LinkButton>
        </Card>
      )}

      {isLeader && <SchoolToday progress={progress} schoolDay={!!schoolDay} />}
    </>
  );
}

/** นักเรียนที่ขาดเรียนติดกัน + กลุ่มเสี่ยงที่ยังไม่มีบันทึกช่วยเหลือ (เฉพาะห้องของครู) */
async function StudentAlerts({ today }: { today: string }) {
  const [profile, settings] = await Promise.all([getProfile(), getSettings()]);
  const rooms = profile?.homerooms ?? [];
  if (!rooms.length) return null;
  const sb = await supabaseServer();
  const followupDays = Number(settings?.screening_rules?.followup_days ?? 14);
  const [alerts, careDue] = await Promise.all([
    consecutiveAbsences(sb, rooms.map((r) => r.classroom_id), today),
    careFollowups(sb, rooms.filter((r) => r.kind === "homeroom").map((r) => r.classroom_id), settings?.current_year ?? 0, addDays(today, -followupDays)),
  ]);
  return (
    <>
      {alerts.length > 0 && (
        <Card className="bg-pink-50">
          <SectionTitle>นักเรียนที่ควรติดตาม</SectionTitle>
          <ul className="flex flex-col gap-2">
            {alerts.map((a) => (
              <li key={a.student_id}>
                <Link href={`/students/${a.student_id}`} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 hover:bg-pink-100/50">
                  <Warning size={26} weight="duotone" className="shrink-0 text-pink-700" />
                  <span className="flex-1">
                    <span className="block font-semibold text-pink-950">{a.name} ขาดเรียน {a.days} วันติด</span>
                    <span className="text-sm text-pink-800">แนะนำ: โทรหาผู้ปกครอง แล้วบันทึกการติดตาม</span>
                  </span>
                  <CaretRight size={20} className="text-pink-700" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {careDue.length > 0 && (
        <Card className="bg-pink-50">
          <SectionTitle>ดูแลช่วยเหลือ: ยังไม่มีบันทึกการช่วยเหลือเกิน {followupDays} วัน</SectionTitle>
          <ul className="flex flex-col gap-2">
            {careDue.map((a) => (
              <li key={a.student_id}>
                <Link href={`/students/${a.student_id}?tab=care`} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 hover:bg-pink-100/50">
                  <HandHeart size={26} weight="duotone" className="shrink-0 text-pink-700" />
                  <span className="flex-1">
                    <span className="block font-semibold text-pink-950">{a.name} · กลุ่ม{a.overall === 3 ? "มีปัญหา" : "เสี่ยง"}</span>
                    <span className="text-sm text-pink-800">{a.last ? `ช่วยเหลือล่าสุด ${formatThaiDate(a.last)}` : "ยังไม่เคยบันทึกการช่วยเหลือ"} · แตะเพื่อบันทึก</span>
                  </span>
                  <CaretRight size={20} className="text-pink-700" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

const SoftHomeToday = soft("today", HomeToday, LoadFailed);
const SoftStudentAlerts = soft("alerts", StudentAlerts);
const SoftSchedule = soft("schedule", MyScheduleToday);
const SoftWorkAlerts = soft("work", WorkAlerts);
const SoftSalaryAck = soft("salary", SalaryAck);
const SoftDirectorInbox = soft("director", DirectorInbox);

/** งานจาก ผอ.: งานของตนที่เลย/ใกล้กำหนด (ภาพรวมทั้งโรงเรียนของ ผอ. อยู่ในกล่อง "งานที่รอท่าน") */
/** ผลเลื่อนเงินเดือนที่ประกาศแล้วแต่ยังไม่รับทราบ (ไม่แสดงตัวเลขบนหน้าแรก) */
async function SalaryAck({ staffId }: { staffId: string }) {
  if (!staffId) return null;
  const sb = await supabaseServer();
  const [{ data: res }, { data: acks }] = await Promise.all([
    sb.from("salary_results").select("round_id, salary_rounds!inner(fiscal_year, round, status)").eq("staff_id", staffId).eq("salary_rounds.status", "published"),
    sb.from("salary_acks").select("round_id").eq("staff_id", staffId),
  ]);
  const done = new Set(((acks ?? []) as { round_id: string }[]).map((a) => a.round_id));
  const wait = ((res ?? []) as unknown as { round_id: string; salary_rounds: { fiscal_year: number; round: number } }[]).filter((r) => !done.has(r.round_id));
  if (!wait.length) return null;
  const r = wait.sort((a, b) => b.salary_rounds.fiscal_year - a.salary_rounds.fiscal_year || b.salary_rounds.round - a.salary_rounds.round)[0];
  return (
    <Link href="/salary" className="flex items-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-teal-400 bg-white p-4 hover:bg-teal-50">
      <Coins size={36} weight="duotone" className="shrink-0 text-[#134E4A]" />
      <span className="flex-1">
        <span className="block font-semibold">ผลการเลื่อนเงินเดือน ปีงบประมาณ {r.salary_rounds.fiscal_year} ครั้งที่ {r.salary_rounds.round} ประกาศแล้ว</span>
        <span className="text-sm text-teal-900">แตะเพื่อดูผลของท่านและกดรับทราบ</span>
      </span>
      <CaretRight size={20} className="text-teal-700" />
    </Link>
  );
}

async function WorkAlerts({ staffId, today }: { staffId: string; today: string }) {
  if (!staffId) return null;
  const sb = await supabaseServer();
  const soon = addDays(today, 3);
  const { data } = await sb.from("task_assignees").select("status, tasks!inner(id, title, due_date, cancelled)")
    .eq("staff_id", staffId).neq("status", "done").eq("tasks.cancelled", false).not("tasks.due_date", "is", null).lte("tasks.due_date", soon);
  const mine = ((data ?? []) as unknown as { tasks: { id: string; title: string; due_date: string } }[]).map((r) => r.tasks).sort((a, b) => a.due_date.localeCompare(b.due_date));
  if (!mine.length) return null;
  return (
    <Card className="bg-teal-50">
      <SectionTitle action={<Link href="/tasks" className="text-sm font-semibold text-teal-800 underline">ดูทั้งหมด</Link>}>งานที่ต้องติดตาม</SectionTitle>
      <ul className="flex flex-col gap-2">
        {mine.map((t) => (
          <li key={t.id}>
            <Link href={`/tasks/${t.id}`} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 hover:bg-teal-100/50">
              <ClipboardText size={26} weight="duotone" className={`shrink-0 ${t.due_date < today ? "text-red-600" : "text-amber-600"}`} />
              <span className="flex-1">
                <span className="block font-semibold">{t.title}</span>
                <span className={`text-sm ${t.due_date < today ? "font-bold text-red-700" : "text-amber-800"}`}>
                  {t.due_date < today ? "เลยกำหนดส่ง" : t.due_date === today ? "ครบกำหนดวันนี้" : "กำหนดส่ง"} {formatThaiDate(t.due_date)}
                </span>
              </span>
              <CaretRight size={20} className="text-teal-700" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function TaskLink({ href, done, at, icon, title, detail }: { href: string; done: boolean; at: string | null; icon: React.ReactNode; title: string; detail: string }) {
  return (
    <Link href={href} className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 ${done ? "bg-green-100" : "border-2 border-dashed border-sky-300 bg-white hover:bg-sky-50"}`}>
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${done ? "bg-green-600 text-white" : "bg-sky-100 text-sky-700"}`}>
        {done ? <CheckCircle size={26} weight="fill" /> : icon}
      </span>
      <span className="flex-1">
        <span className="block font-semibold">{title}</span>
        <span className={`text-sm ${done ? "text-green-800" : "text-muted"}`}>{done ? `บันทึกแล้ว ${formatTime(at)} น. · ${detail}` : "ยังไม่บันทึก · แตะเพื่อเริ่ม"}</span>
      </span>
      {!done && <CaretRight size={20} className="text-sky-700" />}
    </Link>
  );
}

function TodayCard({ room, p, schoolDay }: { room: { classroom_id: number; grade: string; room: number }; p?: Progress; schoolDay: boolean }) {
  const done = [p?.line_at, p?.milk_at, p?.brush_at].filter(Boolean).length;
  const base = `/attendance?c=${room.classroom_id}`;
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">งานวันนี้ · {classroomName(room)}</h2>
        <span className="text-sm text-muted">เสร็จ {done} จาก 3</span>
      </div>
      <div className="mb-3 h-2 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-green-600" style={{ width: `${(done / 3) * 100}%` }} />
      </div>
      {schoolDay ? (
        <div className="grid gap-2 md:grid-cols-3">
          <TaskLink href={`${base}&k=line`} done={!!p?.line_at} at={p?.line_at ?? null} icon={<ClipboardText size={26} weight="duotone" />}
            title="เช็กชื่อเข้าแถว" detail={`มา ${(p?.present ?? 0) + (p?.late ?? 0)} ลา ${p?.leave ?? 0} ขาด ${p?.absent ?? 0}`} />
          <TaskLink href={`${base}&k=milk`} done={!!p?.milk_at} at={p?.milk_at ?? null} icon={<Drop size={26} weight="duotone" />} title="ดื่มนม" detail="ครบแล้ว" />
          <TaskLink href={`${base}&k=brush`} done={!!p?.brush_at} at={p?.brush_at ?? null} icon={<Tooth size={26} weight="duotone" />} title="แปรงฟัน" detail="ครบแล้ว" />
        </div>
      ) : (
        <p className="text-muted">วันนี้ไม่มีงานบันทึกประจำวัน</p>
      )}
    </Card>
  );
}

function SchoolToday({ progress, schoolDay }: { progress: Progress[]; schoolDay: boolean }) {
  if (!progress.length) return null;
  const missing = progress.filter((p) => !p.line_at);
  const totals = progress.reduce((a, p) => ({ students: a.students + p.students, present: a.present + p.present + p.late, leave: a.leave + p.leave, absent: a.absent + p.absent }),
    { students: 0, present: 0, leave: 0, absent: 0 });
  return (
    <Card>
      <SectionTitle action={<LinkButton href="/reports?tab=daily" variant="ghost" size="sm">ดูรายงาน</LinkButton>}>ทุกห้องวันนี้</SectionTitle>
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <div className="rounded-2xl bg-slate-100 px-3 py-2.5"><p className="font-display text-2xl font-bold">{totals.students}</p><p className="text-sm">นักเรียนทั้งหมด</p></div>
        <div className="rounded-2xl bg-green-100 px-3 py-2.5 text-green-900"><p className="font-display text-2xl font-bold">{totals.present}</p><p className="text-sm">มาเรียน</p></div>
        <div className="rounded-2xl bg-sky-100 px-3 py-2.5 text-sky-900"><p className="font-display text-2xl font-bold">{totals.leave}</p><p className="text-sm">ลา</p></div>
        <div className="rounded-2xl bg-red-100 px-3 py-2.5 text-red-900"><p className="font-display text-2xl font-bold">{totals.absent}</p><p className="text-sm">ขาด</p></div>
      </div>
      {schoolDay && (
        <p className={`mb-3 rounded-xl px-3 py-2 text-sm font-semibold ${missing.length ? "bg-amber-100 text-amber-950" : "bg-green-100 text-green-900"}`}>
          {missing.length ? `ยังไม่เช็กชื่อ ${missing.length} ห้อง: ${missing.map(classroomName).join(", ")}` : "ทุกห้องเช็กชื่อเข้าแถวแล้ว"}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {progress.map((p) => (
          <Link key={p.classroom_id} href={`/attendance?c=${p.classroom_id}`}
            className={`rounded-2xl border-2 px-3 py-2.5 ${p.line_at ? "border-green-200 bg-green-50" : "border-amber-300 bg-amber-50"}`}>
            <p className="font-display font-semibold">{classroomName(p)}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              <Badge tone={p.line_at ? "green" : "amber"}>แถว</Badge>
              <Badge tone={p.milk_at ? "green" : "gray"}>นม</Badge>
              <Badge tone={p.brush_at ? "green" : "gray"}>ฟัน</Badge>
            </div>
            <p className="mt-1 truncate text-xs text-muted">{p.homeroom ?? "ยังไม่มีครูที่ปรึกษา"}</p>
          </Link>
        ))}
      </div>
    </Card>
  );
}

async function consecutiveAbsences(sb: Awaited<ReturnType<typeof supabaseServer>>, classroomIds: number[], today: string) {
  if (!classroomIds.length) return [];
  // คำนวณในฐานข้อมูล: คืนเฉพาะนักเรียนที่ขาดติดต่อกันตั้งแต่ 3 วัน (ไม่ติดเพดาน 1,000 แถว และไม่ต้องดึงรายชื่อทีละห้อง)
  const { data } = await sb.rpc("consecutive_absences", { p_classrooms: classroomIds, p_since: addDays(today, -21) });
  return ((data ?? []) as { student_id: string; prefix: string | null; first_name: string; last_name: string; days: number }[])
    .map((s) => ({ student_id: s.student_id, name: fullName(s, true), days: s.days }));
}

/** นักเรียนกลุ่มเสี่ยง/มีปัญหาในห้องที่เป็นครูที่ปรึกษา ที่ไม่มีบันทึกการช่วยเหลือตั้งแต่วันที่ since */
async function careFollowups(sb: Awaited<ReturnType<typeof supabaseServer>>, rooms: number[], year: number, since: string) {
  if (!rooms.length || !year) return [];
  const { data } = await sb.from("screenings").select("student_id, overall, students(prefix, first_name, last_name, status)")
    .eq("year", year).in("classroom_id", rooms).gte("overall", 2);
  const rows = ((data ?? []) as unknown as { student_id: string; overall: number; students: { prefix: string | null; first_name: string; last_name: string; status: string } }[])
    .filter((r) => r.students?.status === "studying");
  if (!rows.length) return [];
  const { data: ivs } = await sb.from("interventions").select("student_id, action_date").in("student_id", rows.map((r) => r.student_id)).order("action_date", { ascending: false });
  const last = new Map<string, string>();
  for (const i of ivs ?? []) if (!last.has(i.student_id)) last.set(i.student_id, i.action_date);
  return rows.filter((r) => !last.get(r.student_id) || last.get(r.student_id)! < since)
    .sort((a, b) => b.overall - a.overall)
    .slice(0, 10)
    .map((r) => ({ student_id: r.student_id, overall: r.overall, last: last.get(r.student_id) ?? null, name: fullName(r.students, true) }));
}

/** ตารางงานวันนี้ของฉัน: นัดหมาย/ประชุม/อบรม/ไปราชการ/เวร ที่เกี่ยวกับท่าน (รายการถึงทุกคนรวมด้วย) */
async function MyScheduleToday({ staffId, today }: { staffId: string; today: string }) {
  if (!staffId) return null;
  const sb = await supabaseServer();
  const { data } = await sb.from("calendar_events")
    .select("id, title, kind, start_time, end_time, place, urgent, checkin, staff_ids, owner_id")
    .lte("starts_on", today).gte("ends_on", today).neq("kind", "holiday")
    .order("start_time", { ascending: true, nullsFirst: true }).limit(30);
  const list = ((data ?? []) as { id: string; title: string; kind: string; start_time: string | null; end_time: string | null; place: string | null; urgent: boolean; checkin: boolean; staff_ids: string[]; owner_id: string | null }[])
    .filter((e) => !e.staff_ids.length || e.staff_ids.includes(staffId) || e.owner_id === staffId);
  if (!list.length) return null;
  return (
    <Card className="bg-violet-50">
      <div className="mb-2 flex items-center gap-2">
        <CalendarCheck size={26} weight="duotone" className="text-violet-700" />
        <SectionTitle>ตารางงานวันนี้ของฉัน</SectionTitle>
      </div>
      <ul className="flex flex-col gap-2">
        {list.map((e) => {
          const k = EVENT_KIND[e.kind] ?? EVENT_KIND.activity;
          return (
            <li key={e.id}>
              <Link href={`/calendar/${e.id}`} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 hover:bg-violet-100/50">
                <span className="w-14 shrink-0 text-center font-bold text-violet-900">{e.start_time ? e.start_time.slice(0, 5) : "ทั้งวัน"}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: k.bg, color: k.fg }}>{k.label}</span>
                    {e.urgent && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">ด่วน</span>}
                    <span className="font-semibold">{e.title}</span>
                  </span>
                  {(e.place || e.checkin) && <span className="mt-0.5 flex items-center gap-1 text-sm text-muted">{e.place && <><MapPin size={14} />{e.place}</>}{e.checkin && <span>{e.place ? " · " : ""}มีเช็กชื่อด้วย QR</span>}</span>}
                </span>
                <CaretRight size={20} className="text-violet-700" />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
