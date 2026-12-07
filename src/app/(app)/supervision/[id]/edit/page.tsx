import { notFound, redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { todayISO } from "@/lib/thai-date";
import { hhmm } from "@/lib/supervision";
import { BookingForm } from "../../booking-form";
import { bookingFormData } from "../../form-data";
import { isCoordinator } from "../../data";

export const metadata = { title: "แก้ไขการจองนิเทศ" };

export default async function EditBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await getProfile();
  const coord = isCoordinator(profile);
  const sb = await supabaseServer();
  const { data: b } = await sb.from("supervision_bookings").select("*").eq("id", id).maybeSingle();
  if (!b) notFound();
  const editable = coord ? !["completed", "cancelled"].includes(b.status) : b.staff_id === profile?.id && ["pending", "returned"].includes(b.status);
  if (!editable) redirect(`/supervision/${id}`);
  const d = await bookingFormData(coord, b.year as number);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title="แก้ไขการจองนิเทศ" module="supervision" back={`/supervision/${id}`} help="supervision"
        subtitle={b.status === "returned" && b.admin_note ? `สิ่งที่ต้องแก้ไข: ${b.admin_note}` : "บันทึกแล้วรายการจะกลับไปรออนุมัติ"} />
      <BookingForm id={id} coordinator={coord} myId={profile?.id ?? ""} today={todayISO()} {...d}
        initial={{
          staff_id: b.staff_id, obs_date: b.obs_date, period: b.period ? String(b.period) : "0", start_time: hhmm(b.start_time), end_time: hhmm(b.end_time),
          classroom_id: b.classroom_id ? String(b.classroom_id) : "", room_label: b.room_label, subject_id: b.subject_id ? String(b.subject_id) : "",
          subject_label: b.subject_label, learning_area: b.learning_area ?? "", topic: b.topic ?? "",
          supervisor_id: b.status === "confirmed" ? (b.supervisor_id ?? "") : "", admin_note: b.admin_note ?? "",
        }} />
    </div>
  );
}
