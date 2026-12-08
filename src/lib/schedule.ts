// ตารางงาน / นัดหมายราชการ — ค่าคงที่และการคำนวณที่ใช้ทั้งฝั่งเซิร์ฟเวอร์และเบราว์เซอร์ (ไม่มี dependency)

export const REMIND_OPTIONS: { value: number; label: string }[] = [
  { value: 30, label: "30 นาที" },
  { value: 60, label: "1 ชั่วโมง" },
  { value: 1440, label: "1 วัน" },
];

export const CHECKIN_STATUS: Record<string, { label: string; bg: string; fg: string }> = {
  present: { label: "มา", bg: "#DCFCE7", fg: "#166534" },
  leave: { label: "ลา", bg: "#FEF3C7", fg: "#92400E" },
  official: { label: "ไปราชการ", bg: "#E0F2FE", fg: "#075985" },
};

/** หมวดที่ "บันทึกเป็นผลงาน" ได้ → ประเภทบันทึกการปฏิบัติงาน */
export const KIND_TO_LOG: Record<string, string> = {
  meeting: "other",
  training: "development",
  official: "assigned",
  activity: "assigned",
  duty: "duty",
};

export type EventLike = {
  title: string; kind: string; starts_on: string; ends_on: string; start_time: string | null; end_time: string | null;
  place: string | null; urgent?: boolean; staff_ids: string[]; owner_id?: string | null;
};

/**
 * ผู้รับแจ้งเตือนเมื่อลงนัดใหม่/แก้วันเวลา: ระบุผู้เกี่ยวข้อง → ผู้เกี่ยวข้อง + ผู้รับผิดชอบ
 * ไม่ระบุ (ทุกคน) → แจ้งทุกคนเฉพาะรายการด่วน มิฉะนั้นแจ้งเฉพาะผู้รับผิดชอบ · ไม่แจ้งผู้บันทึกเอง
 */
export function pushAudience(e: Pick<EventLike, "staff_ids" | "owner_id" | "urgent">, allActive: string[], me: string | null): string[] {
  const base = e.staff_ids.length ? [...e.staff_ids, e.owner_id] : e.urgent ? allActive : [e.owner_id];
  return [...new Set(base.filter((x): x is string => Boolean(x) && x !== me))];
}

/** วันเวลามีผลต่อผู้เข้าร่วม (เปลี่ยนแล้วต้องแจ้งใหม่) */
export function whenChanged(a: Partial<EventLike> | null, b: EventLike): boolean {
  if (!a) return true;
  return a.starts_on !== b.starts_on || a.ends_on !== b.ends_on || (a.start_time ?? null)?.slice(0, 5) !== (b.start_time ?? null)?.slice(0, 5)
    || (a.place ?? null) !== (b.place ?? null);
}

const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export function shortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${TH_MONTH[m - 1]} ${String(y + 543).slice(2)}`;
}

/** ข้อความสั้นสำหรับแจ้งเตือน: "12 ธ.ค. 69 09:00 น. · ห้องประชุม" */
export function whenText(e: Pick<EventLike, "starts_on" | "ends_on" | "start_time" | "place">): string {
  const d = e.ends_on && e.ends_on !== e.starts_on ? `${shortDate(e.starts_on)} – ${shortDate(e.ends_on)}` : shortDate(e.starts_on);
  return [d + (e.start_time ? ` ${e.start_time.slice(0, 5)} น.` : ""), e.place].filter(Boolean).join(" · ");
}

/** ชั่วโมงจากเวลาเริ่ม–สิ้นสุด (ปัดครึ่งชั่วโมง) · ไม่มีเวลา = null */
export function hoursBetween(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const h = (toMin(end) - toMin(start)) / 60;
  return h > 0 ? Math.round(h * 2) / 2 : null;
}

/** แปลง "123/2569" หรือ "123" (ปีปัจจุบัน) → {no, year} */
export function parseBookNo(s: string, defaultYear: number): { no: number; year: number } | null {
  const m = s.trim().match(/^(\d{1,6})(?:\s*\/\s*(\d{4}))?$/);
  if (!m) return null;
  return { no: Number(m[1]), year: m[2] ? Number(m[2]) : defaultYear };
}

// ---------------------------------------------------------------------
// ICS (RFC 5545)
// ---------------------------------------------------------------------
export type IcsEvent = {
  id: string; title: string; detail: string | null; kind: string; starts_on: string; ends_on: string;
  start_time: string | null; end_time: string | null; place: string | null; urgent: boolean; updated_at: string;
};

function icsEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** พับบรรทัดยาว 75 ไบต์ (ไม่ตัดกลางอักขระ UTF-8) */
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ""; }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const ymd = (iso: string) => iso.replace(/-/g, "");
const hms = (t: string) => t.slice(0, 8).replace(/:/g, "").padEnd(6, "0");
function addDay(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
function stamp(ts: string): string {
  return new Date(ts).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function buildIcs(events: IcsEvent[], calName: string, kindLabel: (k: string) => string): string {
  const L: string[] = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TSR-SIS//schedule//TH", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(calName)}`, "X-WR-TIMEZONE:Asia/Bangkok", "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "BEGIN:VTIMEZONE", "TZID:Asia/Bangkok", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0700", "TZOFFSETTO:+0700", "TZNAME:ICT", "END:STANDARD", "END:VTIMEZONE",
  ];
  for (const e of events) {
    L.push("BEGIN:VEVENT", `UID:${e.id}@tsr-sis`, `DTSTAMP:${stamp(e.updated_at)}`);
    if (e.start_time && e.ends_on === e.starts_on) {
      L.push(`DTSTART;TZID=Asia/Bangkok:${ymd(e.starts_on)}T${hms(e.start_time)}`);
      L.push(`DTEND;TZID=Asia/Bangkok:${ymd(e.ends_on)}T${hms(e.end_time && e.end_time > e.start_time ? e.end_time : e.start_time)}`);
    } else {
      L.push(`DTSTART;VALUE=DATE:${ymd(e.starts_on)}`, `DTEND;VALUE=DATE:${ymd(addDay(e.ends_on))}`);
    }
    L.push(`SUMMARY:${icsEscape(`${e.urgent ? "[ด่วน] " : ""}${e.title}`)}`, `CATEGORIES:${icsEscape(kindLabel(e.kind))}`);
    if (e.place) L.push(`LOCATION:${icsEscape(e.place)}`);
    const desc = [e.start_time && e.ends_on !== e.starts_on ? `เวลา ${e.start_time.slice(0, 5)} น.` : "", e.detail ?? ""].filter(Boolean).join("\n");
    if (desc) L.push(`DESCRIPTION:${icsEscape(desc)}`);
    L.push("END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------
// ชื่อไฟล์แนบ: storage รับเฉพาะอักขระ ASCII → เข้ารหัสชื่อไฟล์ (ภาษาไทย) เป็น base64url ในพาธ
// พาธ: <event_id>/<เวลา>-<base64url ชื่อไฟล์>
// ---------------------------------------------------------------------
export function encodeFileName(name: string): string {
  const bytes = new TextEncoder().encode([...name].slice(-80).join(""));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeFileName(path: string): string {
  const seg = path.split("/").pop() ?? path;
  const enc = seg.replace(/^\d+-/, "");
  try {
    const bin = atob(enc.replace(/-/g, "+").replace(/_/g, "/"));
    const name = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    return name || seg;
  } catch {
    return seg;
  }
}
