"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { CYCLE_STEPS, PLC_ITEMS, TOPIC_TYPES, plcHours } from "@/lib/plc";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}(:\d{2})?$/;
const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);
const txt = (v: unknown, max: number) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s.slice(0, max) : null;
};

export type PlcMemberInput = { staff_id: string | null; name: string; role: string | null };
export type PlcInput = {
  act_date: string; start_time?: string | null; end_time?: string | null; round_no?: number | null;
  learning_area?: string | null; group_name: string; title: string; topic_type: string; cycle_step?: string | null;
  prev_id?: string | null; location?: string | null;
  issue?: string | null; cause?: string | null; principle?: string | null; activity?: string | null; result?: string | null; application?: string | null;
  model_staff_id?: string | null; model_name?: string | null; subject_label?: string | null; class_label?: string | null; lesson_topic?: string | null;
  plan_check?: Record<string, string>; supervision_id?: string | null; video_url?: string | null; recorder_position?: string | null;
  members: PlcMemberInput[]; draft?: boolean;
};

function refresh(id?: string) {
  revalidatePath("/plc");
  if (id) revalidatePath(`/plc/${id}`);
}

/** บันทึก/แก้ไขบันทึก PLC พร้อมรายชื่อสมาชิก (ไฟล์อัปโหลดแยกหลังได้รหัสบันทึก) */
export async function savePlc(id: string | null, f: PlcInput): Promise<Result<{ id: string }>> {
  if (id && !UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const group_name = txt(f.group_name, 200), title = txt(f.title, 300);
  if (!group_name) return { ok: false, error: "กรุณาใส่ชื่อกลุ่ม PLC" };
  if (!title) return { ok: false, error: "กรุณาใส่ชื่อกิจกรรม" };
  if (!DATE.test(f.act_date ?? "")) return { ok: false, error: "กรุณาเลือกวันที่" };
  if (!TOPIC_TYPES[f.topic_type]) return { ok: false, error: "ประเภทหัวข้อไม่ถูกต้อง" };
  if (f.cycle_step && !CYCLE_STEPS[f.cycle_step]) return { ok: false, error: "ขั้นของวงจร PLC ไม่ถูกต้อง" };
  for (const t of [f.start_time, f.end_time]) if (t && !TIME.test(t)) return { ok: false, error: "เวลาไม่ถูกต้อง" };
  if (f.start_time && f.end_time && f.end_time <= f.start_time) return { ok: false, error: "เวลาสิ้นสุดต้องหลังเวลาเริ่ม" };
  for (const u of [f.prev_id, f.model_staff_id, f.supervision_id]) if (u && !UUID.test(u)) return { ok: false, error: "ข้อมูลอ้างอิงไม่ถูกต้อง" };
  if (f.prev_id && f.prev_id === id) return { ok: false, error: "เลือกบันทึกก่อนหน้าเป็นบันทึกเดียวกันไม่ได้" };
  const video = txt(f.video_url, 500);
  if (video && !/^https?:\/\/\S+$/.test(video)) return { ok: false, error: "ลิงก์วิดีโอต้องขึ้นต้นด้วย https://" };
  const round = f.round_no == null || (f.round_no as unknown) === "" ? null : Number(f.round_no);
  if (round != null && !(Number.isInteger(round) && round >= 1 && round <= 99)) return { ok: false, error: "ครั้งที่ต้องเป็นเลข 1–99" };

  const members = (f.members ?? [])
    .map((m) => ({ staff_id: m.staff_id && UUID.test(m.staff_id) ? m.staff_id : null, name: txt(m.name, 200), role: txt(m.role, 60) }))
    .filter((m) => m.name)
    .filter((m, i, a) => !m.staff_id || a.findIndex((x) => x.staff_id === m.staff_id) === i);
  if (members.length > 60) return { ok: false, error: "สมาชิกได้ไม่เกิน 60 คน" };

  const lesson = Boolean(TOPIC_TYPES[f.topic_type].lesson);
  const plan_check: Record<string, string> = {};
  if (lesson) for (const [k, v] of Object.entries(f.plan_check ?? {})) if (/^\d$/.test(k) && typeof v === "string" && v.trim()) plan_check[k] = v.trim().slice(0, 600);

  const row: Record<string, unknown> = {
    act_date: f.act_date, start_time: f.start_time || null, end_time: f.end_time || null,
    hours: plcHours(f.start_time, f.end_time), round_no: round,
    learning_area: txt(f.learning_area, 100), group_name, title, topic_type: f.topic_type,
    cycle_step: f.cycle_step || null, prev_id: f.prev_id || null, location: txt(f.location, 300),
    model_staff_id: lesson ? f.model_staff_id || null : null, model_name: lesson ? txt(f.model_name, 200) : null,
    subject_label: lesson ? txt(f.subject_label, 200) : null, class_label: lesson ? txt(f.class_label, 60) : null,
    lesson_topic: lesson ? txt(f.lesson_topic, 300) : null, plan_check,
    supervision_id: TOPIC_TYPES[f.topic_type].supervision ? f.supervision_id || null : null,
    video_url: video, recorder_position: txt(f.recorder_position, 200),
    updated_at: new Date().toISOString(),
  };
  for (const it of PLC_ITEMS) row[it.key] = txt(f[it.key], it.key === "activity" ? 12000 : 8000);

  const sb = await supabaseServer();
  let plcId = id;
  if (id) {
    const { data: cur } = await sb.from("plc_records").select("status").eq("id", id).maybeSingle();
    if (!cur) return { ok: false, error: "ไม่พบบันทึก หรือไม่มีสิทธิ์แก้ไข" };
    if (cur.status !== "certified") row.status = f.draft ? "draft" : "submitted";
    const { data, error } = await sb.from("plc_records").update(row).eq("id", id).select("id");
    if (error || !data?.length) return { ok: false, error: thai(error?.message, "แก้ไขไม่สำเร็จ (บันทึกที่รับรองแล้วแก้ไขได้เฉพาะผู้บริหาร)") };
  } else {
    row.status = f.draft ? "draft" : "submitted";
    const { data, error } = await sb.from("plc_records").insert(row).select("id").single();
    if (error || !data) return { ok: false, error: thai(error?.message, "บันทึกไม่สำเร็จ") };
    plcId = data.id as string;
  }

  const { error: de } = await sb.from("plc_members").delete().eq("plc_id", plcId!);
  if (de) return { ok: false, error: "บันทึกรายชื่อสมาชิกไม่สำเร็จ" };
  if (members.length) {
    const { error: me } = await sb.from("plc_members").insert(members.map((m, i) => ({ plc_id: plcId, seq: i + 1, ...m })));
    if (me) return { ok: false, error: "บันทึกรายชื่อสมาชิกไม่สำเร็จ" };
  }
  refresh(plcId!);
  return { ok: true, id: plcId! };
}

/** บันทึกรายการไฟล์ (แผน/รูป) หลังอัปโหลดเข้า bucket plc-files */
export async function setPlcFiles(id: string, files: { plan_file: string | null; photos: string[] }): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const own = (p: string) => p.startsWith(`${id}/`) && !p.includes("..") && p.length <= 400;
  const okRef = (p: string) => own(p) || /^https:\/\/\S+$/.test(p);
  const photos = (files.photos ?? []).filter(okRef).slice(0, 6);
  const plan = files.plan_file && okRef(files.plan_file) ? files.plan_file : null;
  const sb = await supabaseServer();
  const { data, error } = await sb.from("plc_records").update({ photos, plan_file: plan, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: "บันทึกไฟล์ไม่สำเร็จ" };
  refresh(id);
  return { ok: true };
}

export async function deletePlc(id: string): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { data: rec } = await sb.from("plc_records").select("photos, plan_file").eq("id", id).maybeSingle();
  const { data, error } = await sb.from("plc_records").delete().eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: "ลบไม่สำเร็จ (บันทึกที่รับรองแล้วลบได้เฉพาะผู้บริหาร)" };
  const paths = [...((rec?.photos as string[]) ?? []), rec?.plan_file as string | null].filter((p): p is string => Boolean(p && p.startsWith(`${id}/`)));
  // ลบไฟล์ด้วยสิทธิ์ระบบ: หลังลบบันทึกแล้วนโยบาย storage จะหาบันทึกไม่พบ
  if (paths.length) await supabaseAdmin().storage.from("plc-files").remove(paths);
  refresh();
  return { ok: true };
}

/** รับรอง/ยกเลิกการรับรอง (ผู้อำนวยการ หัวหน้าฝ่ายวิชาการ ผู้ดูแลระบบ) · แจ้งผู้บันทึกเมื่อรับรอง */
export async function certifyPlc(id: string, on: boolean): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "รายการไม่ถูกต้อง" };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("plc_certify", { p_plc: id, p_on: on });
  if (error) return { ok: false, error: thai(error.message, "รับรองไม่สำเร็จ") };
  if (on) {
    const { data } = await sb.from("plc_records").select("title, created_by").eq("id", id).maybeSingle();
    if (data?.created_by) {
      after(() => pushToStaff([data.created_by as string], { title: "บันทึก PLC ได้รับการรับรองแล้ว", body: String(data.title), url: withBase(`/plc/${id}`) }).catch(() => {}));
    }
  }
  refresh(id);
  return { ok: true };
}

export type PlcImportPayload = Omit<import("@/lib/plc-import").PlcImportItem, "recorder" | "members"> & {
  created_by: string; model_staff_id: string | null; members: { staff_id: string | null; name: string; role: string | null }[];
};

/** นำเข้าบันทึกระบบเดิม (ผู้อำนวยการ/ผู้ดูแลระบบ) · นำเข้าซ้ำได้ ปรับปรุงตามรหัสเดิม */
export async function importPlc(items: PlcImportPayload[]): Promise<Result<{ inserted: number; updated: number }>> {
  if (!Array.isArray(items) || items.length > 100) return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  for (const it of items) {
    if (!/^PLC-[123]-[\w-]{1,40}$/.test(it.legacy_id ?? "") || !DATE.test(it.act_date ?? "") || !UUID.test(it.created_by ?? "")) return { ok: false, error: `รายการ ${it.legacy_id ?? "?"} ไม่ถูกต้อง` };
    if (!TOPIC_TYPES[it.topic_type]) return { ok: false, error: `รายการ ${it.legacy_id}: ประเภทไม่ถูกต้อง` };
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("plc_import", { p: items });
  if (error) return { ok: false, error: thai(error.message, "นำเข้าไม่สำเร็จ") };
  refresh();
  const d = (data ?? {}) as { inserted?: number; updated?: number };
  return { ok: true, inserted: d.inserted ?? 0, updated: d.updated ?? 0 };
}
