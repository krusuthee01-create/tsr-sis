import { supabaseServer } from "@/lib/supabase/server";
import { ResearchView, type ResearchItem } from "./research-view";

// หน้าสาธารณะ (ไม่ต้องเข้าสู่ระบบ): คลังวิจัยในชั้นเรียนที่ ผอ. อนุมัติแล้ว — แสดงข้อมูลงานและบทคัดย่อ ไม่เปิดไฟล์
export const metadata = { title: "คลังวิจัยในชั้นเรียน", description: "คลังวิจัยในชั้นเรียนออนไลน์ โรงเรียนอนุบาลเทพสุนทรินทร์" };
export const dynamic = "force-dynamic";

export default async function ResearchPage() {
  const sb = await supabaseServer();
  const [{ data, error }, { data: auth }] = await Promise.all([sb.rpc("research_library"), sb.auth.getUser()]);
  if (error) console.error("research_library", error.message);
  return <ResearchView items={(data ?? []) as ResearchItem[]} signedIn={Boolean(auth.user)} failed={Boolean(error)} />;
}
