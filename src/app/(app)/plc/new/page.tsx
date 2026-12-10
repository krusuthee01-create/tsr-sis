import { redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName } from "@/lib/domain";
import { NEXT_STEP, TOPIC_TYPES } from "@/lib/plc";
import { todayISO } from "@/lib/thai-date";
import { PlcForm, type PlcFormInit } from "../plc-form";
import { formData, prevRecord } from "../data";

export const metadata = { title: "บันทึก PLC" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewPlcPage({ searchParams }: { searchParams: Promise<{ prev?: string; type?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  if (!profile) redirect("/login");
  const sb = await supabaseServer();
  const [{ staff, supervisions, recent }, prev] = await Promise.all([formData(sb, profile.id), prevRecord(sb, sp.prev && UUID.test(sp.prev) ? sp.prev : null)]);
  const me = { staff_id: profile.id, name: fullName(profile), role: "ผู้บันทึก" };
  const myArea = staff.find((s) => s.id === profile.id)?.area ?? null;

  let init: PlcFormInit = {
    act_date: todayISO(), start_time: "15:30", end_time: "16:30", round_no: null, learning_area: myArea, group_name: "", title: "",
    topic_type: sp.type && TOPIC_TYPES[sp.type] ? sp.type : "learning", cycle_step: null, prev_id: null, location: "",
    issue: "", cause: "", principle: "", activity: "", result: "", application: "", plan_check: {}, photos: [], plan_file: null, members: [me],
  };
  if (prev) {
    // ต่อวงจร: ดึงข้อมูลหัว สมาชิก และข้อ 1–3 จากขั้นก่อนหน้า
    const { data: full } = await sb.from("plc_records").select("learning_area, group_name, title, topic_type, round_no, location, model_staff_id, model_name, subject_label, class_label, lesson_topic, recorder_position").eq("id", prev.id).maybeSingle();
    const { data: mem } = await sb.from("plc_members").select("staff_id, name, role").eq("plc_id", prev.id).order("seq");
    const p = (full ?? {}) as Partial<PlcFormInit>;
    const members = ((mem ?? []) as PlcFormInit["members"]);
    init = {
      ...init, ...p, round_no: p.round_no ? p.round_no + 1 : null,
      cycle_step: NEXT_STEP[prev.cycle_step ?? ""] ?? "action", prev_id: prev.id,
      issue: prev.issue ?? "", cause: prev.cause ?? "", principle: prev.principle ?? "",
      members: members.length ? (members.some((m) => m.staff_id === profile.id) ? members : [...members, me]) : [me],
    };
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="บันทึกกิจกรรม PLC" module="plc" back="/plc" help="plc"
        subtitle={prev ? `ต่อจาก “${prev.title}” — ข้อ 1–3 ดึงมาจากขั้นก่อนหน้าแล้ว ปรับได้ตามจริง` : "แบบบันทึก 7 ข้อ: ประเด็น สาเหตุ หลักการ กิจกรรม ผล การนำไปใช้ รูปภาพ"} />
      <PlcForm init={init} staff={staff} supervisions={supervisions} prev={prev} recent={recent} fileUrls={{}} canDelete={false} />
    </div>
  );
}
