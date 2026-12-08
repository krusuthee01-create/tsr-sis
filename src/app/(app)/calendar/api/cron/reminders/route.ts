// ตัวตั้งเวลาบนเซิร์ฟเวอร์ (crontab school-platform ทุก 5 นาที): แจ้งเตือนนัดหมายล่วงหน้าตามที่ผู้ลงนัดตั้งไว้
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { pushToStaff } from "@/lib/saraban/push";
import { withBase } from "@/lib/base-path";
import { EVENT_KIND } from "@/lib/tasks";
import { whenText } from "@/lib/schedule";

export const dynamic = "force-dynamic";

type Due = { event_id: string; title: string; kind: string; starts_on: string; start_time: string | null; place: string | null; urgent: boolean; staff_ids: string[] };

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { data, error } = await supabaseAdmin().rpc("event_due_reminders");
  if (error) {
    console.error("event_due_reminders", error.message);
    return NextResponse.json({ error: "อ่านรายการแจ้งเตือนไม่สำเร็จ" }, { status: 500 });
  }
  const due = (data ?? []) as Due[];
  await Promise.all(due.map((d) =>
    pushToStaff(d.staff_ids, {
      title: `${d.urgent ? "ด่วน · " : ""}ใกล้ถึงเวลา: ${EVENT_KIND[d.kind]?.label ?? ""} ${d.title}`.slice(0, 120),
      body: whenText({ ...d, ends_on: d.starts_on }),
      url: withBase(`/calendar/${d.event_id}`),
    }).catch((e) => console.error("event reminder push", (e as Error).message)),
  ));
  return NextResponse.json({ events: due.length });
}
