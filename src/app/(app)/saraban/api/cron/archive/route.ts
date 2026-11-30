// งานกลางคืน (00:30 น. เวลาไทย จาก supercronic): จัดเก็บหนังสือที่ผู้รับอ่านครบอัตโนมัติ แล้วย้ายไฟล์เข้าแฟ้มจัดเก็บบน Drive
// หนังสือเก่าที่ปิดเรื่องไว้ก่อนแล้วทยอยย้ายคืนละไม่เกิน 50 เรื่อง
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { syncDriveArchive } from "@/lib/saraban/archive-sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { data: closed, error } = await supabaseAdmin().rpc("saraban_auto_close");
  if (error) console.error("saraban_auto_close", error);
  const drive = await syncDriveArchive(50);
  if (drive.error) console.error("saraban drive archive:", drive.error);
  return NextResponse.json({ autoClosed: error ? null : closed, drive });
}
