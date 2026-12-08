// ตัวตั้งเวลาบนเซิร์ฟเวอร์ (crontab school-platform เช้าวันทำการ): สรุปตารางงานวันนี้ของแต่ละคน วันละครั้ง
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { pushToStaff } from "@/lib/saraban/push";
import { withBase } from "@/lib/base-path";
import { todayISO } from "@/lib/thai-date";
import { EVENT_KIND } from "@/lib/tasks";

export const dynamic = "force-dynamic";

type Item = { title: string; kind: string; start_time: string | null; place: string | null; urgent: boolean };

function digestBody(items: Item[]): string {
  const lines = items.slice(0, 4).map((i) => `${i.start_time ? i.start_time.slice(0, 5) + " " : ""}${i.urgent ? "[ด่วน] " : ""}${EVENT_KIND[i.kind]?.label ?? ""} ${i.title}`);
  if (items.length > 4) lines.push(`และอีก ${items.length - 4} รายการ`);
  return lines.join("\n");
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const sb = supabaseAdmin();
  const today = todayISO();
  const { data: first } = await sb.rpc("scheduler_claim", { p_job: "calendar_digest", p_key: today });
  if (!first) return NextResponse.json({ skipped: "ส่งสรุปของวันนี้แล้ว" });
  const { data, error } = await sb.rpc("event_daily_digest", { p_date: today });
  if (error) {
    console.error("event_daily_digest", error.message);
    return NextResponse.json({ error: "อ่านตารางงานไม่สำเร็จ" }, { status: 500 });
  }
  const rows = (data ?? []) as { staff_id: string; items: Item[] }[];
  await Promise.all(rows.map((r) =>
    pushToStaff([r.staff_id], { title: `ตารางงานวันนี้ ${r.items.length} รายการ`, body: digestBody(r.items), url: withBase("/calendar") })
      .catch((e) => console.error("digest push", (e as Error).message)),
  ));
  return NextResponse.json({ staff: rows.length });
}
