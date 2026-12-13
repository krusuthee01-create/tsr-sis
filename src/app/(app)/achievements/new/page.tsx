import { redirect } from "next/navigation";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { fullName } from "@/lib/domain";
import { CATEGORIES, SCHOOL_CATEGORIES } from "@/lib/achievements";
import { todayISO } from "@/lib/thai-date";
import { AchievementForm, type AchFormInit } from "../achievement-form";
import { canReview, staffOptions } from "../data";

export const metadata = { title: "บันทึกผลงาน" };

export default async function NewAchievementPage({ searchParams }: { searchParams: Promise<{ cat?: string; for?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  if (!profile) redirect("/login");
  const sb = await supabaseServer();
  const [staff, reviewer] = await Promise.all([staffOptions(sb), canReview(sb)]);
  const category = sp.cat && CATEGORIES[sp.cat] ? sp.cat : "competition";
  const self = sp.for === "student" || SCHOOL_CATEGORIES.has(category) ? [] : [{ kind: "staff" as const, student_id: null, staff_id: profile.id, name: fullName(profile), class_label: null, role: "awardee" }];
  const init: AchFormInit = {
    category, level: null, result: null, result_note: null, title: "", event_name: null, organizer: null, award_date: todayISO(),
    description: null, for_school: SCHOOL_CATEGORIES.has(category), sar_standards: [], link_url: null, publish: false, photo_consent: false,
    people: self, certificate: null, photos: [],
  };
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="บันทึกผลงาน" module="achievements" back="/achievements" help="achievements"
        subtitle="บันทึกครั้งเดียว แล้วผูกกับทุกคนที่เกี่ยวข้อง — ผู้ตรวจสอบจะยืนยันเทียบกับเกียรติบัตร" />
      <AchievementForm init={init} staff={staff} fileUrls={{}} canDelete={false} reviewer={reviewer} />
    </div>
  );
}
