import "server-only";
import { fullName } from "@/lib/domain";
import type { supabaseServer } from "@/lib/supabase/server";
import type { PrevRec, StaffOpt, SupOpt } from "./plc-form";

type SB = Awaited<ReturnType<typeof supabaseServer>>;
type Name = { prefix: string | null; first_name: string; last_name: string | null };

export const PLC_COLS = "id, year, term, act_date, start_time, end_time, hours, round_no, learning_area, group_name, title, topic_type, cycle_step, prev_id, location, issue, cause, principle, activity, result, application, model_staff_id, model_name, subject_label, class_label, lesson_topic, plan_check, supervision_id, plan_file, photos, video_url, created_by, recorder_position, status, certified_by, certified_at, legacy_id, legacy_type, legacy_pdf, created_at";

export async function canManagePlc(sb: SB): Promise<boolean> {
  const { data } = await sb.rpc("can_manage_plc");
  return data === true;
}

/** ข้อมูลประกอบฟอร์ม: รายชื่อครู การนิเทศ บันทึกล่าสุดของฉัน */
export async function formData(sb: SB, me: string) {
  const [st, sup, rec] = await Promise.all([
    sb.from("staff").select("id, prefix, first_name, last_name, learning_area").eq("active", true).eq("approved", true).order("first_name"),
    sb.from("supervision_bookings").select("id, staff_id, obs_date, room_label, subject_label, topic, learning_area, staff:staff_id(prefix, first_name, last_name)")
      .in("status", ["confirmed", "completed"]).order("obs_date", { ascending: false }).limit(200),
    sb.from("plc_records").select("id, title, act_date, cycle_step").eq("created_by", me).order("act_date", { ascending: false }).limit(30),
  ]);
  const staff: StaffOpt[] = ((st.data ?? []) as (Name & { id: string; learning_area: string | null })[]).map((s) => ({ id: s.id, name: fullName(s), area: s.learning_area }));
  const supervisions: SupOpt[] = ((sup.data ?? []) as unknown as (Omit<SupOpt, "teacher"> & { staff: Name | null })[]).map(({ staff: t, ...s }) => ({ ...s, teacher: t ? fullName(t) : "—" }));
  const recent = (rec.data ?? []) as { id: string; title: string; act_date: string; cycle_step: string | null }[];
  return { staff, supervisions, recent };
}

export async function prevRecord(sb: SB, id: string | null | undefined): Promise<PrevRec | null> {
  if (!id) return null;
  const { data } = await sb.from("plc_records").select("id, title, act_date, cycle_step, issue, cause, principle, activity").eq("id", id).maybeSingle();
  return (data as PrevRec | null) ?? null;
}

/** URL ชั่วคราวของไฟล์ใน bucket (ไม่รวมลิงก์ภายนอกจากระบบเดิม) */
export async function signedUrls(sb: SB, paths: (string | null | undefined)[]): Promise<Record<string, string>> {
  const own = [...new Set(paths.filter((p): p is string => Boolean(p && !/^https?:\/\//.test(p))))];
  if (!own.length) return {};
  const { data } = await sb.storage.from("plc-files").createSignedUrls(own, 3600);
  const out: Record<string, string> = {};
  for (const d of data ?? []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  return out;
}
