// ปฏิทินส่วนตัว (ICS) สำหรับ Google Calendar / iPhone — สาธารณะ แต่ต้องมีลิงก์ลับของครูแต่ละคน
import { supabaseAdmin } from "@/lib/supabase/server";
import { EVENT_KIND } from "@/lib/tasks";
import { buildIcs, type IcsEvent } from "@/lib/schedule";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = raw.replace(/\.ics$/, "");
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response("not found", { status: 404 });
  const sb = supabaseAdmin();
  const [{ data, error }, { data: s }] = await Promise.all([
    sb.rpc("ics_events", { p_token: token }),
    sb.from("school_settings").select("school_name").eq("id", 1).maybeSingle(),
  ]);
  if (error) return new Response("error", { status: 500 });
  const events = (data ?? []) as IcsEvent[];
  // ลิงก์ที่ยกเลิกแล้ว/ไม่มีอยู่: ตอบ 404 (ไม่บอกว่ามีลิงก์นี้หรือไม่)
  if (!events.length) {
    const { count } = await sb.from("staff_ics_tokens").select("staff_id", { count: "exact", head: true }).eq("token", token);
    if (!count) return new Response("not found", { status: 404 });
  }
  const body = buildIcs(events, `ตารางงาน ${s?.school_name ?? ""}`.trim(), (k) => EVENT_KIND[k]?.label ?? k);
  return new Response(body, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=900", "Content-Disposition": 'inline; filename="schedule.ics"' },
  });
}
