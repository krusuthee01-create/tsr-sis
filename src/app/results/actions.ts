"use server";

import { headers } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { ReportEntry, ReportStudent } from "@/components/report-card";

export type LookupResult =
  | { ok: true; student: ReportStudent; reports: ReportEntry[] }
  | { ok: false; error: string };

/** ผู้ปกครอง/นักเรียนเข้าดูผลการเรียน: ตรวจรหัสและจำกัดการลองในฐานข้อมูล (report_lookup เรียกได้เฉพาะเซิร์ฟเวอร์) */
export async function lookupResults(studentCode: string, code: string): Promise<LookupResult> {
  const sc = String(studentCode ?? "").replace(/\s/g, "");
  const pin = String(code ?? "").replace(/\D/g, "");
  if (!/^[0-9A-Za-z]{1,20}$/.test(sc)) return { ok: false, error: "กรุณากรอกเลขประจำตัวนักเรียน" };
  if (pin.length !== 6) return { ok: false, error: "รหัสเข้าดูผลมี 6 หลัก ดูได้จากสลิปที่ได้รับจากครูประจำชั้น" };

  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64);
  let data: unknown, error: { message: string } | null;
  try {
    ({ data, error } = await supabaseAdmin().rpc("report_lookup", { p_student_code: sc, p_code: pin, p_ip: ip }));
  } catch (e) {
    console.error("report_lookup", e instanceof Error ? e.message : e);
    return { ok: false, error: "ระบบไม่พร้อมใช้งานชั่วคราว กรุณาลองใหม่ภายหลัง" };
  }
  if (error) {
    console.error("report_lookup", error.message);
    return { ok: false, error: "ระบบไม่พร้อมใช้งานชั่วคราว กรุณาลองใหม่ภายหลัง" };
  }
  const r = data as { error?: string; remaining?: number; minutes?: number; message?: string | null; student?: ReportStudent; reports?: ReportEntry[] };
  if (r.error === "locked") return { ok: false, error: `ลองผิดหลายครั้งเกินไป กรุณารอ ${r.minutes ?? 15} นาทีแล้วลองใหม่ หรือติดต่อครูประจำชั้น` };
  if (r.error === "invalid") {
    return { ok: false, error: r.remaining && r.remaining > 0
      ? `เลขประจำตัวหรือรหัสไม่ถูกต้อง (ลองได้อีก ${r.remaining} ครั้ง)`
      : "เลขประจำตัวหรือรหัสไม่ถูกต้อง ระบบพักการเข้าดูของเลขประจำตัวนี้ 15 นาที" };
  }
  if (r.error === "not_open") return { ok: false, error: r.message || "ยังไม่เปิดให้ดูผลการเรียน โปรดรอประกาศจากโรงเรียน" };
  if (!r.student || !r.reports) return { ok: false, error: "ระบบไม่พร้อมใช้งานชั่วคราว กรุณาลองใหม่ภายหลัง" };
  return { ok: true, student: r.student, reports: r.reports };
}
