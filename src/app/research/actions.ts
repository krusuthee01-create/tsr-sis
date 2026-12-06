"use server";

import { after } from "next/server";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { withBase } from "@/lib/base-path";
import { pushToStaff } from "@/lib/saraban/push";
import { newRequestToken } from "@/lib/research/watermark";
import { REQUEST_PURPOSES, REQUESTER_ROLES } from "@/lib/work";

export type RequestInput = {
  name: string; organization: string; role: string; contact: string; purpose: string; purpose_detail: string; consent: boolean;
  /** ช่องกับดักบอท (ต้องว่าง) */
  website?: string;
};

const thai = (m: string | undefined, fallback: string) => (m && /[฀-๿]/.test(m) ? m : fallback);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^0\d{8,9}$/;

/** ผู้ขอ (ไม่ต้องเข้าสู่ระบบ) ส่งคำขอดาวน์โหลดไฟล์วิจัย → คืนรหัสลิงก์ติดตามคำขอ · แจ้ง ผอ./ผู้ดูแลระบบ */
export async function createResearchRequest(researchId: string, input: RequestInput): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  if (typeof researchId !== "string" || !/^[0-9a-f-]{36}$/i.test(researchId) || !input || typeof input !== "object") return { ok: false, error: "ข้อมูลไม่ถูกต้อง" };
  if (input.website) return { ok: false, error: "ส่งคำขอไม่สำเร็จ" };
  const name = String(input.name ?? "").trim(), organization = String(input.organization ?? "").trim();
  const raw = String(input.contact ?? "").trim();
  const contact = raw.includes("@") ? raw.toLowerCase() : raw.replace(/[\s-]/g, "");
  if (name.length < 2) return { ok: false, error: "กรุณากรอกชื่อ-สกุล" };
  if (organization.length < 2) return { ok: false, error: "กรุณากรอกหน่วยงาน/สถานศึกษา" };
  if (!EMAIL.test(contact) && !PHONE.test(contact)) return { ok: false, error: "กรุณากรอกอีเมล หรือเบอร์โทรศัพท์ 10 หลัก ให้ถูกต้อง" };
  if (!(REQUEST_PURPOSES as readonly string[]).includes(input.purpose)) return { ok: false, error: "กรุณาเลือกวัตถุประสงค์" };
  if (input.purpose === "อื่น ๆ" && String(input.purpose_detail ?? "").trim().length < 3) return { ok: false, error: "กรุณาระบุรายละเอียดวัตถุประสงค์" };
  if (input.role && !(REQUESTER_ROLES as readonly string[]).includes(input.role)) return { ok: false, error: "สถานะผู้ขอไม่ถูกต้อง" };
  if (input.consent !== true) return { ok: false, error: "กรุณายอมรับเงื่อนไขการใช้ผลงานและการเก็บข้อมูลส่วนบุคคล" };

  const { token, hash } = newRequestToken();
  const sb = await supabaseServer();
  const { error } = await sb.rpc("research_request_create", {
    p_id: researchId, p_hash: hash,
    p: { name, organization, role: input.role, contact, purpose: input.purpose, purpose_detail: String(input.purpose_detail ?? "").slice(0, 1000), consent: true },
  });
  if (error) return { ok: false, error: thai(error.message, "ส่งคำขอไม่สำเร็จ กรุณาลองใหม่") };

  after(async () => {
    const admin = supabaseAdmin();
    const [{ data: staff }, { data: w }] = await Promise.all([
      admin.from("staff").select("id, saraban_role, roles").eq("active", true).eq("approved", true),
      admin.from("work_submissions").select("title").eq("id", researchId).maybeSingle(),
    ]);
    const ids = ((staff ?? []) as { id: string; saraban_role: string | null; roles: string[] | null }[])
      .filter((s) => s.saraban_role === "director" || (s.roles ?? []).includes("admin")).map((s) => s.id);
    if (ids.length) await pushToStaff(ids, { title: `มีผู้ขอดาวน์โหลดงานวิจัย (${organization})`, body: (w?.title as string) ?? "", url: withBase("/work/requests") })
      .catch((e) => console.error("research request push", (e as Error).message));
  });
  return { ok: true, token };
}
