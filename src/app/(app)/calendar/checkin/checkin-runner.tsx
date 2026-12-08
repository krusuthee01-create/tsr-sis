"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle, WarningCircle, MapPin } from "@phosphor-icons/react";
import { Button, Card } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { formatTime } from "@/lib/thai-date";

type State = { step: "gps" | "sending" } | { step: "ok"; title: string; at: string; already: boolean } | { step: "error"; text: string; retryGps?: boolean };

function position(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("เครื่องนี้ไม่รองรับการระบุตำแหน่ง"));
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
  });
}

/** สแกน QR → เช็กชื่อทันที (ตรวจตำแหน่งเมื่อรายการกำหนดให้อยู่ในบริเวณโรงเรียน) */
export function CheckinRunner({ event, code, geofence }: { event: string; code: string; geofence: boolean }) {
  const [s, setS] = useState<State>({ step: geofence ? "gps" : "sending" });
  const ran = useRef(false);

  const run = useCallback(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(event) || !code) return setS({ step: "error", text: "QR ไม่ถูกต้อง กรุณาสแกนจากหน้าจอของผู้จัดอีกครั้ง" });
    let lat: number | null = null, lng: number | null = null, acc: number | null = null;
    if (geofence) {
      setS({ step: "gps" });
      try {
        const p = await position();
        lat = p.coords.latitude; lng = p.coords.longitude; acc = p.coords.accuracy;
      } catch (e) {
        const denied = (e as GeolocationPositionError).code === 1;
        return setS({ step: "error", retryGps: true, text: denied ? "ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง — เปิดสิทธิ์ตำแหน่งของเบราว์เซอร์ แล้วกดลองใหม่" : "ระบุตำแหน่งไม่สำเร็จ — เปิด GPS แล้วกดลองใหม่" });
      }
    }
    setS({ step: "sending" });
    const { data, error } = await supabaseBrowser().rpc("event_checkin", { p_event: event, p_code: code, p_lat: lat, p_lng: lng, p_accuracy: acc });
    if (error || !data) {
      const m = error?.message ?? "";
      return setS({ step: "error", retryGps: geofence && /ห่างจากโรงเรียน|GPS/.test(m), text: /[฀-๿]/.test(m) ? m : "เช็กชื่อไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วสแกนใหม่" });
    }
    const d = data as { already: boolean; checked_at: string; title: string };
    setS({ step: "ok", title: d.title, at: d.checked_at, already: d.already });
    navigator.vibrate?.(80);
  }, [event, code, geofence]);

  useEffect(() => { if (!ran.current) { ran.current = true; void run(); } }, [run]);

  if (s.step !== "ok" && s.step !== "error") {
    return (
      <Card className="flex flex-col items-center gap-3 py-10 text-center" aria-live="polite">
        {s.step === "gps" ? <MapPin size={56} weight="duotone" className="animate-pulse text-sky-600" /> : <span className="size-12 animate-spin rounded-full border-4 border-sky-200 border-t-navy-700" aria-hidden />}
        <p className="text-lg font-semibold">{s.step === "gps" ? "กำลังตรวจตำแหน่ง…" : "กำลังเช็กชื่อ…"}</p>
        {s.step === "gps" && <p className="text-sm text-muted">ถ้าเบราว์เซอร์ถามสิทธิ์ตำแหน่ง กด &ldquo;อนุญาต&rdquo;</p>}
      </Card>
    );
  }
  if (s.step === "ok") {
    return (
      <Card className="flex flex-col items-center gap-2 border-2 border-green-300 bg-green-50 py-10 text-center" role="status">
        <CheckCircle size={72} weight="fill" className="text-green-600" />
        <p className="text-2xl font-bold text-green-900">{s.already ? "ลงชื่อไว้แล้ว" : "ลงชื่อสำเร็จ"}</p>
        <p className="text-lg font-semibold">{s.title}</p>
        <p className="text-green-900">เวลา {formatTime(s.at)} น.</p>
        <Link href={`/calendar/${event}`} className="mt-2 font-semibold text-navy-700 underline">ดูรายละเอียด</Link>
      </Card>
    );
  }
  return (
    <Card className="flex flex-col items-center gap-3 border-2 border-red-300 bg-red-50 py-8 text-center" role="alert">
      <WarningCircle size={64} weight="fill" className="text-red-600" />
      <p className="text-lg font-semibold text-red-900">{s.text}</p>
      {s.retryGps && <Button onClick={() => void run()}>ลองใหม่</Button>}
      <Link href="/calendar" className="font-semibold text-navy-700 underline">ไปปฏิทิน</Link>
    </Card>
  );
}
