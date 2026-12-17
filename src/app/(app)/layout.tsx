import { redirect } from "next/navigation";
import { getProfile, getSettings, supabaseServer } from "@/lib/supabase/server";
import { AppShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [profile, settings, flags] = await Promise.all([getProfile(), getSettings(), navFlags()]);
  if (!profile || !profile.approved || !profile.active) redirect("/pending");
  return (
    <AppShell profile={profile} flags={flags} schoolName={settings?.school_name ?? "โรงเรียนอนุบาลเทพสุนทรินทร์"}>
      {children}
    </AppShell>
  );
}

/** เมนูที่เห็นเฉพาะผู้เกี่ยวข้อง (เช่น ครูอัตราจ้างในรอบประเมิน กรรมการ และผู้บริหาร) */
async function navFlags(): Promise<string[]> {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("ct_involved");
  return data === true ? ["contract_eval"] : [];
}
