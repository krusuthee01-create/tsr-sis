"use client";
// หน้าข้อมูลนักเรียน › การ์ด "ตำแหน่งบ้าน" (เฉพาะผู้มีสิทธิ์ข้อมูลดูแลช่วยเหลือ)
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, NavigationArrow } from "@phosphor-icons/react";
import { Button, Card, SectionTitle } from "@/components/ui";
import { HOME_SOURCE, directionsUrl, formatAccuracy, type HomeSource, type LatLng } from "@/lib/geo";
import { formatThaiDate } from "@/lib/thai-date";
import { divIcon, houseSvg, destroyMap, loadLeaflet, LAYERS } from "./leaflet";
import { HomePinDialog, type HomeTarget } from "./home-pin-dialog";

export type StudentHome = { latitude: number; longitude: number; accuracy_m: number | null; source: HomeSource; note: string | null; updated_at: string; by: string | null };

export function StudentHomeCard({ studentId, name, room, home, school, canEdit }: {
  studentId: string; name: string; room: string; home: StudentHome | null; school: LatLng | null; canEdit: boolean;
}) {
  const router = useRouter();
  const el = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<HomeTarget | null>(null);
  const p = home ? { lat: Number(home.latitude), lng: Number(home.longitude) } : null;

  useEffect(() => {
    if (!p || !el.current) return;
    let map: import("leaflet").Map | null = null;
    let dead = false;
    loadLeaflet().then((L) => {
      if (dead || !el.current) return;
      map = L.map(el.current, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false })
        .setView([p.lat, p.lng], 16);
      map.attributionControl.setPrefix(false);
      L.tileLayer(LAYERS.street.url, { attribution: LAYERS.street.attribution }).addTo(map);
      L.marker([p.lat, p.lng], { icon: divIcon(L, houseSvg("visited").replace(/fill="#16A34A"/, 'fill="#1E3A8A"'), 36, 44), interactive: false }).addTo(map);
    }).catch(() => {});
    return () => { dead = true; destroyMap(map); };
  }, [p?.lat, p?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Card className="md:col-span-2">
      <SectionTitle>ตำแหน่งบ้าน</SectionTitle>
      {p && home ? (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="relative isolate h-48 overflow-hidden rounded-2xl border border-line bg-slate-100"><div ref={el} className="size-full" aria-label="แผนที่ตำแหน่งบ้าน" role="img" /></div>
          <div className="flex flex-col gap-2 text-sm">
            <p>{p.lat.toFixed(6)}, {p.lng.toFixed(6)}</p>
            <p className="text-muted">{HOME_SOURCE[home.source]}{home.accuracy_m != null ? ` ${formatAccuracy(Number(home.accuracy_m))}` : ""}<br />
              บันทึก {formatThaiDate(home.updated_at.slice(0, 10))}{home.by ? ` โดย ${home.by}` : ""}</p>
            {home.note && <p>{home.note}</p>}
            <a className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-navy-700 px-3 font-semibold text-white" href={directionsUrl(p)} target="_blank" rel="noopener noreferrer"><NavigationArrow size={18} weight="fill" /> นำทาง (Google Maps)</a>
            {canEdit && <Button variant="secondary" size="sm" onClick={() => setTarget({ studentId, name, room, mode: "map", current: { lat: p.lat, lng: p.lng, accuracy: home.accuracy_m, note: home.note } })}><MapPin size={18} weight="bold" /> ย้ายหมุด</Button>}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm text-muted">ยังไม่ได้ปักหมุดบ้าน</p>
          {canEdit && <Button variant="secondary" size="sm" onClick={() => setTarget({ studentId, name, room, mode: "gps", current: null })}><MapPin size={18} weight="bold" /> ปักหมุดบ้าน</Button>}
        </div>
      )}
      <HomePinDialog target={target} school={school} onClose={() => setTarget(null)} onSaved={() => router.refresh()} />
    </Card>
  );
}
