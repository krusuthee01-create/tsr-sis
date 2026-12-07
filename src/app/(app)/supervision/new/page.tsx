import { getProfile } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { todayISO } from "@/lib/thai-date";
import { BookingForm } from "../booking-form";
import { bookingFormData } from "../form-data";
import { isCoordinator } from "../data";

export const metadata = { title: "จองนิเทศ" };

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ staff?: string; date?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  const coord = isCoordinator(profile);
  const d = await bookingFormData(coord);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title={coord ? "จองนิเทศ / บันทึกการนิเทศ" : "จองนิเทศ"} module="supervision" back="/supervision" help="supervision"
        subtitle={coord ? "จองแทนครู เลือกผู้นิเทศแล้วอนุมัติทันที หรือบันทึกการนิเทศย้อนหลัง" : "เลือกวัน คาบ และห้องที่ต้องการให้นิเทศ — ฝ่ายวิชาการอนุมัติและมอบหมายผู้นิเทศ"} />
      <BookingForm id={null} coordinator={coord} myId={profile?.id ?? ""} today={todayISO()} {...d}
        initial={{
          staff_id: coord ? (sp.staff ?? "") : (profile?.id ?? ""), obs_date: /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : "",
          period: "", start_time: "", end_time: "", classroom_id: "", room_label: "", subject_id: "", subject_label: "", learning_area: "", topic: "",
          supervisor_id: "", admin_note: "",
        }} />
    </div>
  );
}
