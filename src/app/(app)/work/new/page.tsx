import { redirect } from "next/navigation";
import { getProfile } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { WORK_KINDS, isWorkKind } from "@/lib/work";
import { termContext } from "../data";
import { formHelpers } from "../form-data";
import { WorkForm } from "../work-form";

export const metadata = { title: "ส่งงาน" };

export default async function NewWorkPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const sp = await searchParams;
  if (sp.kind === "training") redirect("/training/new");
  const kind = isWorkKind(sp.kind) ? sp.kind : "lesson_plan";
  const [profile, terms] = await Promise.all([getProfile(), termContext()]);
  const { subjects, area } = await formHelpers(profile?.id ?? "", terms.current.year, terms.current.term);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title={`ส่ง${WORK_KINDS[kind].label}`} module="work" back="/work" help={kind === "research" ? "research" : "work"} subtitle={kind === "research" ? "กรอกบทคัดย่อและแนบไฟล์ PDF ฉบับเต็ม เมื่อ ผอ. อนุมัติแล้วงานจะขึ้นคลังวิจัยของโรงเรียน (คนทั่วไปเห็นบทคัดย่อ ไฟล์ต้องขออนุญาตก่อน)" : kind === "teaching_media" ? "ใส่ลิงก์หรือแนบไฟล์สื่อ เมื่อ ผอ. อนุมัติแล้วสื่อจะขึ้นคลังสื่อการเรียนรู้ของโรงเรียน" : "กรอกรายละเอียดแล้วแนบไฟล์ ผู้บริหารจะได้รับแจ้งเตือนทันที"} />
      <WorkForm id={null} kind={kind} terms={terms.options} subjects={subjects}
        initial={{ kind, year: terms.current.year, term: terms.current.term, learning_area: area, subject_code: "", title: "", grade_label: "", note: "", media_type: "", media_url: "", abstract: "", tags: "" }} />
    </div>
  );
}
