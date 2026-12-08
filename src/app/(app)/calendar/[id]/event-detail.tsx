"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Clock, MapPin, User, UsersThree, Bell, FileText, Paperclip, Trash, QrCode, Printer, PencilSimple, NotePencil, X, Eye } from "@phosphor-icons/react";
import { Button, Card } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { withBase } from "@/lib/base-path";
import { formatThaiDate, formatTime } from "@/lib/thai-date";
import { EVENT_KIND } from "@/lib/tasks";
import { CHECKIN_STATUS, KIND_TO_LOG, REMIND_OPTIONS, decodeFileName, encodeFileName } from "@/lib/schedule";
import { EventDialog } from "../event-dialog";
import { logEventAsWork } from "../actions";

export type DetailEvent = {
  id: string; title: string; detail: string | null; kind: string; starts_on: string; ends_on: string; start_time: string | null; end_time: string | null;
  place: string | null; group_id: number | null; staff_ids: string[]; owner_id: string | null; created_by: string | null; urgent: boolean;
  visibility: "all" | "related"; remind_minutes: number | null; checkin: boolean; checkin_geofence: boolean; files: string[];
};
export type Attendee = { staff_id: string; name: string; status?: string; method?: string; checked_at?: string; distance_m?: number | null };
type Opt = { id: string; name: string };

const FILE_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp";
const MIME: Record<string, string> = {
  pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
};

export function EventDetail({ ev, book, files, canEdit, today, attendees: initial, myStatus, isParticipant, school, groups, staff }: {
  ev: DetailEvent & { owner_name: string | null; group_name: string | null };
  book: { id: string; label: string; subject: string } | null;
  files: { path: string; url: string }[];
  canEdit: boolean; today: string; attendees: Attendee[]; myStatus: string | null; isParticipant: boolean;
  school: string; groups: { id: number; name: string }[]; staff: Opt[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [attendees, setAttendees] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => setAttendees(initial), [initial]);

  const k = EVENT_KIND[ev.kind] ?? EVENT_KIND.activity;
  const time = ev.start_time ? `${ev.start_time.slice(0, 5)}${ev.end_time ? `–${ev.end_time.slice(0, 5)}` : ""} น.` : null;
  const dateText = `${formatThaiDate(ev.starts_on, "weekday")}${ev.ends_on !== ev.starts_on ? ` – ${formatThaiDate(ev.ends_on, "weekday")}` : ""}`;
  const canLog = isParticipant && !!KIND_TO_LOG[ev.kind] && ev.starts_on <= today;
  const live = ev.checkin && today >= ev.starts_on && today <= ev.ends_on;

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setMsg(null);
    if (ev.files.length + list.length > 5) return setMsg({ ok: false, text: "แนบได้ไม่เกิน 5 ไฟล์" });
    const sb = supabaseBrowser();
    const added: string[] = [];
    for (const f of Array.from(list)) {
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
      if (!MIME[ext]) { setMsg({ ok: false, text: `${f.name}: รองรับ PDF Word Excel และรูปภาพ` }); continue; }
      if (f.size > 10 * 1024 * 1024) { setMsg({ ok: false, text: `${f.name}: ไฟล์ใหญ่เกิน 10 MB` }); continue; }
      const path = `${ev.id}/${Date.now()}-${encodeFileName(f.name)}`;
      const { error } = await sb.storage.from("event-files").upload(path, f, { contentType: MIME[ext] });
      if (error) { setMsg({ ok: false, text: `${f.name}: อัปโหลดไม่สำเร็จ` }); continue; }
      added.push(path);
    }
    if (added.length) {
      const { error } = await sb.from("calendar_events").update({ files: [...ev.files, ...added] }).eq("id", ev.id);
      if (error) setMsg({ ok: false, text: "บันทึกไฟล์แนบไม่สำเร็จ" });
      router.refresh();
    }
  }
  function removeFile(path: string) {
    if (!confirm(`ลบไฟล์ ${decodeFileName(path)}?`)) return;
    start(async () => {
      const sb = supabaseBrowser();
      const { error } = await sb.from("calendar_events").update({ files: ev.files.filter((p) => p !== path) }).eq("id", ev.id);
      if (error) return setMsg({ ok: false, text: "ลบไม่สำเร็จ" });
      await sb.storage.from("event-files").remove([path]);
      router.refresh();
    });
  }
  function logWork() {
    start(async () => {
      const r = await logEventAsWork(ev.id);
      setMsg(r.ok ? { ok: true, text: r.already ? "รายการนี้อยู่ในบันทึกการปฏิบัติงานแล้ว" : "บันทึกเป็นผลงานแล้ว (ดูที่ บันทึกการปฏิบัติงาน)" } : { ok: false, text: r.error });
    });
  }

  return (
    <>
      <Card className={`no-print flex flex-col gap-3 ${ev.urgent ? "border-2 border-red-300" : ""}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full px-2.5 py-0.5 text-sm font-bold" style={{ background: k.bg, color: k.fg }}>{k.label}</span>
          {ev.urgent && <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-sm font-bold text-white">ด่วน</span>}
          {ev.visibility === "related" && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-semibold text-slate-700"><Eye size={14} />เฉพาะผู้เกี่ยวข้อง</span>}
          <div className="flex-1" />
          {canEdit && <Button size="sm" variant="secondary" onClick={() => setEditing(true)}><PencilSimple size={18} /> แก้ไข</Button>}
        </div>
        <dl className="grid gap-2 sm:grid-cols-2">
          <Row icon={<Clock size={20} />} label="วันเวลา">{dateText}{time && <><br />{time}</>}</Row>
          {ev.place && <Row icon={<MapPin size={20} />} label="สถานที่">{ev.place}</Row>}
          {ev.owner_name && <Row icon={<User size={20} />} label="ผู้รับผิดชอบ">{ev.owner_name}{ev.group_name ? ` · ฝ่าย${ev.group_name}` : ""}</Row>}
          <Row icon={<UsersThree size={20} />} label="ผู้เกี่ยวข้อง">{ev.staff_ids.length ? `${ev.staff_ids.length} คน` : "ครูทุกคน"}</Row>
          {ev.remind_minutes && <Row icon={<Bell size={20} />} label="แจ้งเตือนล่วงหน้า">{REMIND_OPTIONS.find((o) => o.value === ev.remind_minutes)?.label}</Row>}
          {book && <Row icon={<FileText size={20} />} label="หนังสืออ้างอิง"><Link href={`/saraban/${book.id}`} className="font-semibold text-navy-700 underline">เลขรับ {book.label}</Link> {book.subject}</Row>}
        </dl>
        {ev.detail && <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3">{ev.detail}</p>}
        {(files.length > 0 || canEdit) && (
          <div className="flex flex-col gap-2">
            <h2 className="font-semibold">ไฟล์แนบ</h2>
            <ul className="flex flex-col gap-1">
              {files.map((f) => (
                <li key={f.path} className="flex items-center gap-2">
                  <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 min-w-0 flex-1 items-center gap-2 text-navy-700 underline"><Paperclip size={18} className="shrink-0" /><span className="truncate">{decodeFileName(f.path)}</span></a>
                  {canEdit && <Button size="sm" variant="ghost" aria-label={`ลบ ${decodeFileName(f.path)}`} disabled={pending} onClick={() => removeFile(f.path)}><Trash size={18} className="text-red-700" /></Button>}
                </li>
              ))}
            </ul>
            {canEdit && ev.files.length < 5 && (
              <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-xl border-[1.5px] border-dashed border-slate-400 px-4 font-semibold hover:bg-slate-50">
                <Paperclip size={18} /> แนบไฟล์ (PDF Word Excel รูป ไม่เกิน 10 MB)
                <input type="file" multiple accept={FILE_ACCEPT} className="sr-only" onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
              </label>
            )}
          </div>
        )}
        {(live && isParticipant) && (
          <div className="rounded-2xl bg-sky-50 p-3 text-sky-950">
            {myStatus ? <p className="font-semibold">สถานะของท่าน: {CHECKIN_STATUS[myStatus]?.label}</p>
              : <p><b>เช็กชื่อเข้าร่วม:</b> ใช้กล้องมือถือสแกน QR ที่ผู้จัดเปิดบนจอ (ต้องเข้าสู่ระบบในมือถือแล้ว){ev.checkin_geofence ? " · ต้องอยู่ในบริเวณโรงเรียนและเปิด GPS" : ""}</p>}
          </div>
        )}
        {canLog && <div><Button variant="secondary" disabled={pending} onClick={logWork}><NotePencil size={20} /> บันทึกเป็นผลงาน</Button></div>}
        {msg && <p role={msg.ok ? "status" : "alert"} className={`font-medium ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
      </Card>

      {canEdit && ev.checkin && <CheckinPanel ev={ev} attendees={attendees} setAttendees={setAttendees} live={live} school={school} dateText={dateText} time={time} />}

      {editing && (
        <EventDialog
          ev={{ ...ev, book_label: book?.label ?? null, start_time: ev.start_time?.slice(0, 5), end_time: ev.end_time?.slice(0, 5) }}
          groups={groups} staff={staff} onClose={() => setEditing(false)} afterDelete={() => router.push("/calendar")} />
      )}
    </>
  );
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <span className="mt-0.5 shrink-0 text-muted" aria-hidden>{icon}</span>
      <div><dt className="text-sm text-muted">{label}</dt><dd className="font-medium">{children}</dd></div>
    </div>
  );
}

// ---------------------------------------------------------------------
// เช็กชื่อ: QR บนจอ · รายชื่อสด · ทำเครื่องหมายแทน · พิมพ์ใบลงชื่อ
// ---------------------------------------------------------------------
function CheckinPanel({ ev, attendees, setAttendees, live, school, dateText, time }: {
  ev: DetailEvent; attendees: Attendee[]; setAttendees: (a: Attendee[]) => void; live: boolean; school: string; dateText: string; time: string | null;
}) {
  const [qrOpen, setQrOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const counts = Object.fromEntries(Object.keys(CHECKIN_STATUS).map((s) => [s, attendees.filter((a) => a.status === s).length]));
  const missing = attendees.length - attendees.filter((a) => a.status).length;

  async function reload() {
    const { data } = await supabaseBrowser().from("event_checkins").select("staff_id, status, method, checked_at, distance_m").eq("event_id", ev.id);
    const m = new Map((data ?? []).map((c) => [c.staff_id as string, c]));
    setAttendees(attendees.map((a) => ({ staff_id: a.staff_id, name: a.name, ...(m.get(a.staff_id) ?? {}) }) as Attendee));
  }
  async function mark(staffId: string, status: string) {
    setErr(null);
    const { error } = await supabaseBrowser().rpc("event_mark", { p_event: ev.id, p_staff: staffId, p_status: status || null });
    if (error) return setErr("บันทึกไม่สำเร็จ");
    await reload();
  }

  return (
    <>
      <Card className="no-print flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex-1 text-lg font-semibold">เช็กชื่อผู้เข้าร่วม</h2>
          {live && <Button onClick={() => setQrOpen(true)}><QrCode size={20} weight="bold" /> เปิด QR บนจอ</Button>}
          <Button variant="secondary" onClick={() => window.print()}><Printer size={20} /> พิมพ์ใบลงชื่อ</Button>
        </div>
        {!live && <p className="text-sm text-muted">เปิด QR ได้เฉพาะวันที่จัด · ก่อน/หลังวันจัดทำเครื่องหมายแทนได้ด้านล่าง</p>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Object.entries(CHECKIN_STATUS).map(([s, v]) => <div key={s} className="rounded-xl p-2 text-center" style={{ background: v.bg, color: v.fg }}><div className="text-2xl font-bold">{counts[s]}</div><div className="text-sm font-semibold">{v.label}</div></div>)}
          <div className="rounded-xl bg-slate-100 p-2 text-center text-slate-700"><div className="text-2xl font-bold">{missing}</div><div className="text-sm font-semibold">ยังไม่ลงชื่อ</div></div>
        </div>
        {err && <p role="alert" className="font-medium text-red-700">{err}</p>}
        <ul className="flex flex-col divide-y divide-line">
          {attendees.map((a, i) => (
            <li key={a.staff_id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="w-7 text-right text-sm text-muted">{i + 1}</span>
              <span className="min-w-40 flex-1 font-medium">{a.name}</span>
              {a.checked_at && <span className="text-sm text-muted">{formatTime(a.checked_at)} น.{a.method === "manual" ? " (ผู้จัดบันทึก)" : ""}</span>}
              <select aria-label={`สถานะ ${a.name}`} value={a.status ?? ""} onChange={(e) => void mark(a.staff_id, e.target.value)}
                className="min-h-10 rounded-lg border border-slate-300 px-2 text-sm font-semibold"
                style={a.status ? { background: CHECKIN_STATUS[a.status]?.bg, color: CHECKIN_STATUS[a.status]?.fg } : undefined}>
                <option value="">— ยังไม่ลงชื่อ —</option>
                {Object.entries(CHECKIN_STATUS).map(([s, v]) => <option key={s} value={s}>{v.label}</option>)}
              </select>
            </li>
          ))}
        </ul>
      </Card>

      <div className="print-only text-[11pt] text-black">
        <h1 className="text-center text-lg font-bold">ใบลงชื่อผู้เข้าร่วม{EVENT_KIND[ev.kind]?.label ?? ""}</h1>
        <p className="text-center">{school}</p>
        <p className="mt-2"><b>เรื่อง</b> {ev.title}</p>
        <p><b>วันที่</b> {dateText}{time ? ` เวลา ${time}` : ""}{ev.place ? ` ณ ${ev.place}` : ""}</p>
        <table className="mt-3 w-full border-collapse [&_td]:border [&_td]:border-black [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:border-black [&_th]:px-2 [&_th]:py-1">
          <thead><tr><th className="w-10">ที่</th><th>ชื่อ – สกุล</th><th className="w-28">เวลา</th><th className="w-32">ลายมือชื่อ</th><th className="w-24">หมายเหตุ</th></tr></thead>
          <tbody>
            {attendees.map((a, i) => (
              <tr key={a.staff_id}>
                <td className="text-center">{i + 1}</td><td>{a.name}</td>
                <td className="text-center">{a.status === "present" && a.checked_at ? `${formatTime(a.checked_at)} น.` : ""}</td>
                <td className="text-center">{a.status === "present" && a.method === "qr" ? "ลงชื่อด้วย QR" : ""}</td>
                <td className="text-center">{a.status && a.status !== "present" ? CHECKIN_STATUS[a.status]?.label : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3">มา {counts.present} คน · ลา {counts.leave} คน · ไปราชการ {counts.official} คน · ไม่ลงชื่อ {missing} คน · รวม {attendees.length} คน</p>
      </div>

      {qrOpen && <QrScreen ev={ev} onClose={() => { setQrOpen(false); void reload(); }} onTick={reload} present={counts.present} total={attendees.length} />}
    </>
  );
}

function QrScreen({ ev, onClose, onTick, present, total }: { ev: DetailEvent; onClose: () => void; onTick: () => Promise<void>; present: number; total: number }) {
  const [src, setSrc] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [left, setLeft] = useState(30);
  const ref = useRef<HTMLDialogElement>(null);
  const exp = useRef(0);
  const tick = useRef(onTick);
  tick.current = onTick;

  useEffect(() => {
    let alive = true;
    async function refresh() {
      const { data, error } = await supabaseBrowser().rpc("event_qr", { p_event: ev.id });
      if (!alive) return;
      if (error || !data) { setErr("ขอรหัส QR ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต"); return; }
      const d = data as { code: string; expires_at: string; geofence: boolean };
      exp.current = Date.parse(d.expires_at);
      const url = `${location.origin}${withBase("/calendar/checkin")}?e=${ev.id}&c=${d.code}${d.geofence ? "&g=1" : ""}`;
      setSrc(await QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: "M" }));
      setErr(null);
    }
    void refresh();
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((exp.current - Date.now()) / 1000));
      setLeft(s);
      if (s <= 2) void refresh();
    }, 1000);
    const poll = setInterval(() => void tick.current(), 8000);
    return () => { alive = false; clearInterval(t); clearInterval(poll); };
  }, [ev.id]);

  return (
    <dialog ref={(el) => { ref.current = el; if (el && !el.open) el.showModal(); }} onClose={onClose} aria-label="QR เช็กชื่อ"
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-white p-0 backdrop:bg-black">
      <div className="flex h-full flex-col items-center justify-center gap-4 p-4 text-center">
        <button type="button" aria-label="ปิดหน้าจอ QR" onClick={() => ref.current?.close()} className="absolute right-4 top-4 flex size-12 items-center justify-center rounded-full bg-slate-100"><X size={26} /></button>
        <h2 className="max-w-3xl text-2xl font-semibold md:text-3xl">{ev.title}</h2>
        <p className="text-lg text-muted">สแกนด้วยกล้องมือถือ (เข้าสู่ระบบ TSR-SIS ไว้แล้ว){ev.checkin_geofence ? " · เปิด GPS" : ""}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src ? <img src={src} alt="QR เช็กชื่อ" className="aspect-square w-[min(70vh,90vw)]" /> : <div className="aspect-square w-[min(70vh,90vw)] animate-pulse rounded-3xl bg-slate-100" />}
        {err && <p role="alert" className="font-medium text-red-700">{err}</p>}
        <p className="text-lg"><span className="font-bold text-green-700">ลงชื่อแล้ว {present}</span> / {total} คน · QR เปลี่ยนใน {left} วินาที</p>
      </div>
    </dialog>
  );
}
