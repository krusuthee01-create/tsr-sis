"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getSettings, supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";
import { EVENT_KIND } from "@/lib/tasks";
import { KIND_TO_LOG, hoursBetween, parseBookNo, pushAudience, whenChanged, whenText, type EventLike } from "@/lib/schedule";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}(:\d{2})?$/;
const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);

export type EventInput = {
  title: string; detail?: string | null; kind: string; starts_on: string; ends_on: string;
  start_time?: string | null; end_time?: string | null; place?: string | null; group_id?: number | null;
  staff_ids: string[]; owner_id?: string | null; urgent?: boolean; visibility?: "all" | "related";
  remind_minutes?: number | null; checkin?: boolean; checkin_geofence?: boolean; book_no?: string | null;
};

const COLS = "id, title, kind, starts_on, ends_on, start_time, end_time, place, staff_ids, owner_id, urgent";

function refresh(id?: string) {
  revalidatePath("/calendar");
  if (id) revalidatePath(`/calendar/${id}`);
  revalidatePath("/");
}

/** ลงนัด/แก้ไข — แจ้งเตือนผู้เกี่ยวข้องเมื่อเป็นรายการใหม่หรือเปลี่ยนวัน เวลา สถานที่ */
export async function saveEvent(id: string | null, f: EventInput): Promise<Result<{ id: string }>> {
  if (id && !UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const title = f.title?.trim() ?? "";
  if (!title || title.length > 200) return { ok: false, error: "กรุณาใส่ชื่อรายการ (ไม่เกิน 200 ตัวอักษร)" };
  if (!EVENT_KIND[f.kind]) return { ok: false, error: "ประเภทไม่ถูกต้อง" };
  if (!DATE.test(f.starts_on) || !DATE.test(f.ends_on) || f.ends_on < f.starts_on) return { ok: false, error: "วันที่สิ้นสุดต้องไม่ก่อนวันเริ่ม" };
  for (const t of [f.start_time, f.end_time]) if (t && !TIME.test(t)) return { ok: false, error: "เวลาไม่ถูกต้อง" };
  if (f.start_time && f.end_time && f.end_time < f.start_time && f.ends_on === f.starts_on) return { ok: false, error: "เวลาสิ้นสุดต้องไม่ก่อนเวลาเริ่ม" };
  const ids = [...new Set((f.staff_ids ?? []).filter((x) => UUID.test(x)))];
  if (f.visibility === "related" && !ids.length) return { ok: false, error: "รายการเฉพาะผู้เกี่ยวข้อง ต้องเลือกผู้เกี่ยวข้องอย่างน้อย 1 คน" };
  if (f.remind_minutes != null && ![30, 60, 1440].includes(f.remind_minutes)) return { ok: false, error: "เวลาแจ้งเตือนล่วงหน้าไม่ถูกต้อง" };

  const sb = await supabaseServer();
  let bookId: string | null = null;
  if (f.book_no?.trim()) {
    const settings = await getSettings();
    const p = parseBookNo(f.book_no, (settings?.current_year as number | undefined) ?? new Date().getFullYear() + 543);
    if (!p) return { ok: false, error: "เลขรับหนังสือไม่ถูกต้อง (เช่น 123 หรือ 123/2569)" };
    const { data: b } = await sb.from("saraban_books").select("id").eq("receive_no", p.no).eq("year", p.year).maybeSingle();
    if (!b) return { ok: false, error: `ไม่พบหนังสือเลขรับ ${p.no}/${p.year} ในสารบรรณ` };
    bookId = b.id as string;
  }

  const [{ data: me }, beforeRes] = await Promise.all([
    sb.rpc("my_staff_id"),
    id ? sb.from("calendar_events").select(COLS).eq("id", id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const before = beforeRes.data as (EventLike & { id: string }) | null;
  if (id && !before) return { ok: false, error: "ไม่พบรายการ" };

  const row = {
    title, detail: f.detail?.trim() || null, kind: f.kind, starts_on: f.starts_on, ends_on: f.ends_on,
    start_time: f.start_time || null, end_time: f.end_time || null, place: f.place?.trim() || null, group_id: f.group_id ?? null,
    staff_ids: ids, owner_id: f.owner_id && UUID.test(f.owner_id) ? f.owner_id : (before?.owner_id ?? null), urgent: !!f.urgent,
    visibility: f.visibility === "related" ? "related" : "all", remind_minutes: f.remind_minutes ?? null,
    checkin: !!f.checkin, checkin_geofence: !!f.checkin && !!f.checkin_geofence, book_id: bookId,
  };
  const res = id
    ? await sb.from("calendar_events").update(row).eq("id", id).select(COLS).maybeSingle()
    : await sb.from("calendar_events").insert(row).select(COLS).maybeSingle();
  if (res.error) {
    console.error("saveEvent", res.error.message);
    return { ok: false, error: res.error.code === "42501" ? "ท่านไม่มีสิทธิ์บันทึกรายการนี้" : thai(res.error.message, "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง") };
  }
  if (!res.data) return { ok: false, error: "ท่านไม่มีสิทธิ์บันทึกรายการนี้" };
  const saved = res.data as EventLike & { id: string };

  if (whenChanged(before, saved) || (!before?.urgent && saved.urgent)) {
    const meId = (me as string | null) ?? null;
    after(async () => {
      try {
        let all: string[] = [];
        if (saved.urgent && !saved.staff_ids.length) {
          const { data } = await supabaseAdmin().from("staff").select("id").eq("active", true).eq("approved", true);
          all = (data ?? []).map((s) => s.id as string);
        }
        const to = pushAudience(saved, all, meId);
        const kind = EVENT_KIND[saved.kind]?.label ?? "";
        await pushToStaff(to, {
          title: `${saved.urgent ? "ด่วน · " : ""}${before ? "เปลี่ยนแปลง" : "นัดหมายใหม่"}: ${kind} ${saved.title}`.slice(0, 120),
          body: whenText(saved),
          url: withBase(`/calendar/${saved.id}`),
        });
      } catch (e) { console.error("calendar push", (e as Error).message); }
    });
  }
  refresh(saved.id);
  return { ok: true, id: saved.id };
}

/** ลบรายการ (ไฟล์แนบลบตาม) */
export async function deleteEvent(id: string): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data: ev } = await sb.from("calendar_events").select("files").eq("id", id).maybeSingle();
  const { error, count } = await sb.from("calendar_events").delete({ count: "exact" }).eq("id", id);
  if (error || !count) return { ok: false, error: "ลบไม่สำเร็จ (ท่านอาจไม่มีสิทธิ์)" };
  const files = (ev?.files as string[] | undefined) ?? [];
  if (files.length) await supabaseAdmin().storage.from("event-files").remove(files).catch(() => null);
  refresh();
  return { ok: true };
}

/** บันทึกรายการที่เข้าร่วมเป็นบันทึกการปฏิบัติงานของตนเอง (กันซ้ำ: วันเดียวกัน ชื่อเดียวกัน) */
export async function logEventAsWork(id: string): Promise<Result<{ already: boolean }>> {
  if (!UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const [{ data: me }, { data: e }] = await Promise.all([
    sb.rpc("my_staff_id"),
    sb.from("calendar_events").select("title, kind, starts_on, ends_on, start_time, end_time, place").eq("id", id).maybeSingle(),
  ]);
  if (!me || !e) return { ok: false, error: "ไม่พบรายการ" };
  const category = KIND_TO_LOG[e.kind as string];
  if (!category) return { ok: false, error: "รายการประเภทนี้บันทึกเป็นผลงานไม่ได้" };
  const days = Math.round((Date.parse(e.ends_on as string) - Date.parse(e.starts_on as string)) / 86400000) + 1;
  const detail = `${EVENT_KIND[e.kind as string]?.label ?? ""}: ${e.title}${e.place ? ` ณ ${e.place}` : ""}${days > 1 ? ` (${days} วัน)` : ""}`.slice(0, 2000);
  const { data: dup } = await sb.from("work_logs").select("id").eq("staff_id", me).eq("log_date", e.starts_on).eq("detail", detail).limit(1);
  if (dup?.length) return { ok: true, already: true };
  const hours = days === 1 ? hoursBetween(e.start_time as string | null, e.end_time as string | null) : null;
  const { error } = await sb.from("work_logs").insert({ staff_id: me, log_date: e.starts_on, category, detail, hours });
  if (error) return { ok: false, error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" };
  revalidatePath("/worklog");
  return { ok: true, already: false };
}
