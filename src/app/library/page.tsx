import { supabaseServer } from "@/lib/supabase/server";
import { LibraryView, type MediaItem } from "./library-view";

// หน้าสาธารณะ (ไม่ต้องเข้าสู่ระบบ): คลังสื่อการเรียนรู้ที่ ผอ. อนุมัติแล้ว — นักเรียน/ผู้ปกครองเปิดจาก QR Code ได้
export const metadata = { title: "คลังสื่อการเรียนรู้", description: "คลังสื่อการเรียนรู้ออนไลน์ โรงเรียนอนุบาลเทพสุนทรินทร์" };
export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const sb = await supabaseServer();
  const [{ data, error }, { data: auth }] = await Promise.all([sb.rpc("media_library"), sb.auth.getUser()]);
  if (error) console.error("media_library", error.message);
  return <LibraryView items={(data ?? []) as MediaItem[]} signedIn={Boolean(auth.user)} failed={Boolean(error)} />;
}
