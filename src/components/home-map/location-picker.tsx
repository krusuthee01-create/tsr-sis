"use client";
// หน้าต่างปักหมุด (ใช้ร่วมกัน: บ้านนักเรียน · ตำแหน่งโรงเรียน) — 3 วิธี: GPS ณ จุดที่ยืน · แตะ/ลากบนแผนที่ · พิมพ์/วางพิกัด
// ไม่บันทึกอัตโนมัติ: ต้องกดยืนยันทุกครั้ง และแจ้ง "บันทึกแล้ว" หลังฐานข้อมูลตอบสำเร็จเท่านั้น (ผู้เรียกเป็นคนแจ้ง)
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { Crosshair, MapTrifold, Keyboard, X, Warning, Trash, Stack } from "@phosphor-icons/react";
import { Button } from "@/components/ui";
import {
  ACCURACY_WARN_M, distanceM, formatAccuracy, formatDistance, geoErrorText, parseLatLng, round6, type LatLng,
} from "@/lib/geo";
import { LAYERS, THAILAND_VIEW, divIcon, destroyMap, loadLeaflet, pickSvg, schoolSvg, type LayerId } from "./leaflet";

export type PickMode = "gps" | "map" | "manual";
export type PickResult = { lat: number; lng: number; accuracy: number | null; source: PickMode; note: string };
type Current = { lat: number; lng: number; accuracy?: number | null } | null;

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  current: Current;
  school?: LatLng | null;
  initialMode?: PickMode;
  autoGps?: boolean;
  gpsLabel?: string;
  allowNote?: boolean;
  initialNote?: string | null;
  onSave: (r: PickResult) => Promise<string | null>;
  onRemove?: () => Promise<string | null>;
};

type Gps = { state: "idle" | "locating" | "error"; msg?: string };

export function LocationPicker(p: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p.open && !d.open) d.showModal();
    if (!p.open && d.open) d.close();
  }, [p.open]);
  return (
    <dialog ref={ref} onClose={p.onClose} aria-labelledby="pick-title"
      className="m-auto max-h-[calc(100dvh-1rem)] w-[min(44rem,calc(100vw-1rem))] overflow-y-auto rounded-3xl p-0 shadow-2xl backdrop:bg-slate-900/50">
      {p.open && <PickerBody {...p} />}
    </dialog>
  );
}

function PickerBody({ onClose, title, subtitle, current, school, initialMode = "gps", autoGps, gpsLabel, allowNote, initialNote, onSave, onRemove }: Props) {
  const [mode, setMode] = useState<PickMode>(initialMode);
  const [point, setPoint] = useState<LatLng | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [source, setSource] = useState<PickMode>(initialMode);
  const [gps, setGps] = useState<Gps>({ state: "idle" });
  const [typed, setTyped] = useState("");
  const [typedErr, setTypedErr] = useState<string | null>(null);
  const [note, setNote] = useState(initialNote ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [layer, setLayer] = useState<LayerId>("street");
  const [mapErr, setMapErr] = useState(false);
  const mapEl = useRef<HTMLDivElement>(null);
  const lf = useRef<{ L: typeof Leaflet; map: Leaflet.Map; tiles: Leaflet.TileLayer; pin?: Leaflet.Marker; circle?: Leaflet.Circle } | null>(null);
  const gpsToken = useRef(0);

  // สร้างแผนที่ในหน้าต่าง
  useEffect(() => {
    let dead = false;
    loadLeaflet().then((L) => {
      if (dead || !mapEl.current) return;
      const start = current ?? school;
      const map = L.map(mapEl.current, { zoomControl: true, attributionControl: true })
        .setView(start ? [start.lat, start.lng] : THAILAND_VIEW.center, start ? 17 : THAILAND_VIEW.zoom);
      map.attributionControl.setPrefix(false);
      const tiles = L.tileLayer(LAYERS.street.url, { attribution: LAYERS.street.attribution, maxZoom: LAYERS.street.maxZoom }).addTo(map);
      if (school) L.marker([school.lat, school.lng], { icon: divIcon(L, schoolSvg(), 48, 56), interactive: false, keyboard: false }).addTo(map);
      if (current) L.marker([current.lat, current.lng], { icon: divIcon(L, pickSvg("#64748B", true), 36, 44), interactive: false, keyboard: false, title: "ตำแหน่งเดิม" }).addTo(map);
      map.on("click", (e: Leaflet.LeafletMouseEvent) => {
        choose({ lat: round6(e.latlng.lat), lng: round6(e.latlng.lng) }, null, "map");
      });
      lf.current = { L, map, tiles };
      setTimeout(() => map.invalidateSize(), 50);
    }).catch(() => setMapErr(true));
    if (autoGps) locate();
    return () => { dead = true; gpsToken.current++; const m = lf.current; destroyMap(m?.map); lf.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // สลับชั้นแผนที่
  useEffect(() => {
    const m = lf.current;
    if (!m) return;
    m.tiles.setUrl(LAYERS[layer].url);
    m.map.attributionControl.removeAttribution(LAYERS[layer === "street" ? "satellite" : "street"].attribution);
    m.map.attributionControl.addAttribution(LAYERS[layer].attribution);
  }, [layer]);

  // วาดหมุดใหม่ + วงความแม่นยำ
  useEffect(() => {
    const m = lf.current;
    if (!m) return;
    m.pin?.remove(); m.circle?.remove(); m.pin = undefined; m.circle = undefined;
    if (!point) return;
    const pin = m.L.marker([point.lat, point.lng], { icon: divIcon(m.L, pickSvg("#DB2777"), 36, 44), draggable: true, title: "ตำแหน่งใหม่ (ลากเพื่อปรับ)" }).addTo(m.map);
    pin.on("dragend", () => {
      const ll = pin.getLatLng();
      choose({ lat: round6(ll.lat), lng: round6(ll.lng) }, null, "map", false);
    });
    m.pin = pin;
    if (accuracy != null) m.circle = m.L.circle([point.lat, point.lng], { radius: accuracy, color: "#DB2777", weight: 1.5, fillOpacity: 0.12, interactive: false }).addTo(m.map);
  }, [point, accuracy]);

  function choose(pt: LatLng, acc: number | null, src: PickMode, fly = true) {
    setPoint(pt); setAccuracy(acc); setSource(src); setErr(null);
    const m = lf.current;
    if (m && fly) m.map.setView([pt.lat, pt.lng], Math.max(m.map.getZoom(), 17));
  }

  function locate() {
    if (!("geolocation" in navigator)) { setGps({ state: "error", msg: "อุปกรณ์นี้ไม่รองรับการระบุตำแหน่ง เลือกตำแหน่งบนแผนที่แทน" }); return; }
    const token = ++gpsToken.current;
    setGps({ state: "locating" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (token !== gpsToken.current) return;
        setGps({ state: "idle" });
        const pt = { lat: round6(pos.coords.latitude), lng: round6(pos.coords.longitude) };
        const acc = Math.round(pos.coords.accuracy * 10) / 10;
        choose(pt, acc, "gps");
        const m = lf.current;
        if (m) m.map.setView([pt.lat, pt.lng], acc > 200 ? 15 : 18);
      },
      (e) => { if (token === gpsToken.current) setGps({ state: "error", msg: geoErrorText(e.code) }); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }
  function cancelGps() { gpsToken.current++; setGps({ state: "idle" }); }

  function applyTyped() {
    const r = parseLatLng(typed);
    if (!r.ok) { setTypedErr(r.error); return; }
    setTypedErr(null);
    choose(r.point, null, "manual");
  }

  async function save() {
    if (!point || busy) return;
    setBusy(true); setErr(null);
    const e = await onSave({ lat: point.lat, lng: point.lng, accuracy: source === "gps" ? accuracy : null, source, note: note.trim() });
    setBusy(false);
    if (e) setErr(e); else onClose();
  }
  async function remove() {
    if (!onRemove || busy) return;
    setBusy(true); setErr(null);
    const e = await onRemove();
    setBusy(false);
    if (e) setErr(e); else onClose();
  }

  const moved = current && point ? distanceM(current, point) : null;
  const modes: { id: PickMode; label: string; icon: React.ReactNode }[] = [
    { id: "gps", label: "ณ จุดที่ยืน", icon: <Crosshair size={20} weight="bold" /> },
    { id: "map", label: "แตะแผนที่", icon: <MapTrifold size={20} weight="bold" /> },
    { id: "manual", label: "พิมพ์พิกัด", icon: <Keyboard size={20} weight="bold" /> },
  ];

  return (
    <div className="flex flex-col gap-3 p-4 text-ink md:p-5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 id="pick-title" className="text-lg font-semibold">{title}</h2>
          {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="ปิด" className="flex size-11 items-center justify-center rounded-xl hover:bg-slate-100"><X size={22} /></button>
      </div>

      <div role="tablist" aria-label="วิธีระบุตำแหน่ง" className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1">
        {modes.map((m) => (
          <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => setMode(m.id)}
            className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold ${mode === m.id ? "bg-white text-navy-800 shadow" : "text-slate-600"}`}>
            {m.icon}<span>{m.label}</span>
          </button>
        ))}
      </div>

      {mode === "gps" && (
        <div className="flex flex-col gap-2">
          {gps.state === "locating" ? (
            <div className="flex items-center gap-3 rounded-2xl bg-sky-50 px-4 py-3 text-sky-950" role="status">
              <span className="size-5 animate-spin rounded-full border-[3px] border-sky-300 border-t-sky-700" aria-hidden />
              <span className="flex-1 font-semibold">กำลังหาตำแหน่ง… (ไม่เกิน 20 วินาที)</span>
              <Button variant="secondary" size="sm" onClick={cancelGps}>ยกเลิก</Button>
            </div>
          ) : (
            <Button size="lg" onClick={locate}><Crosshair size={22} weight="bold" /> {point && source === "gps" ? "หาใหม่" : gpsLabel ?? "บันทึกพิกัด ณ จุดที่ยืน"}</Button>
          )}
          {gps.state === "error" && (
            <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-900">{gps.msg} <button type="button" className="font-semibold underline" onClick={() => setMode("map")}>แตะแผนที่</button> · <button type="button" className="font-semibold underline" onClick={() => setMode("manual")}>พิมพ์พิกัด</button></p>
          )}
        </div>
      )}
      {mode === "map" && <p className="rounded-2xl bg-slate-50 px-4 py-2.5 text-sm">แตะบนแผนที่ตรงตำแหน่งที่ต้องการ (ใช้ได้ทุกวิธี) แล้วลากหมุดสีชมพูเพื่อปรับ · สลับเป็น <b>ภาพดาวเทียม</b> ช่วยหาหลังคาบ้านได้</p>}
      {mode === "manual" && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="pick-typed" className="text-sm font-semibold">พิกัด (ละติจูด, ลองจิจูด) หรือวางลิงก์ Google Maps</label>
          <div className="flex gap-2">
            <input id="pick-typed" className="field-input min-w-0 flex-1" inputMode="decimal" placeholder="15.123456, 104.123456" value={typed}
              onChange={(e) => { setTyped(e.target.value); setTypedErr(null); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyTyped(); } }}
              aria-invalid={!!typedErr} aria-describedby="pick-typed-err" />
            <Button variant="secondary" onClick={applyTyped}>แสดงบนแผนที่</Button>
          </div>
          <p id="pick-typed-err" className="min-h-5 text-sm text-red-700">{typedErr}</p>
        </div>
      )}

      <div className="relative isolate overflow-hidden rounded-2xl border border-line">
        <div ref={mapEl} className="h-[min(48vh,22rem)] w-full bg-slate-100" aria-label="แผนที่สำหรับเลือกตำแหน่ง" />
        {mapErr && <p className="absolute inset-0 z-[500] flex items-center justify-center bg-white/90 p-4 text-center text-sm">โหลดแผนที่ไม่ได้ ยังพิมพ์พิกัดหรือใช้ GPS ได้</p>}
        <button type="button" onClick={() => setLayer(layer === "street" ? "satellite" : "street")}
          className="absolute right-2 top-2 z-[500] flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-semibold shadow-md">
          <Stack size={18} weight="bold" /> {layer === "street" ? LAYERS.satellite.label : LAYERS.street.label}
        </button>
      </div>

      {point ? (
        <div className="flex flex-col gap-1.5 rounded-2xl bg-pink-50 px-4 py-3 text-sm text-pink-950" aria-live="polite">
          <p><b>ตำแหน่งใหม่</b> {point.lat.toFixed(6)}, {point.lng.toFixed(6)} {source === "gps" && accuracy != null && <b className="whitespace-nowrap">ความแม่นยำ {formatAccuracy(accuracy)}</b>}</p>
          {source === "gps" && accuracy != null && accuracy > ACCURACY_WARN_M && (
            <p className="flex gap-1.5 rounded-xl bg-amber-100 px-3 py-2 text-amber-950"><Warning size={18} weight="fill" className="mt-0.5 shrink-0" />ตำแหน่งอาจคลาดเคลื่อน ลองออกไปที่โล่งแล้วกด &quot;หาใหม่&quot; หรือลากหมุดไปที่บ้าน</p>
          )}
          {moved != null && <p>ห่างจากตำแหน่งเดิม <b>{formatDistance(moved)}</b> (ระยะเส้นตรง) — หมุดสีเทาจางคือตำแหน่งเดิม</p>}
        </div>
      ) : (
        <p className="text-sm text-muted">{current ? `ตำแหน่งเดิม ${current.lat.toFixed(6)}, ${current.lng.toFixed(6)}${current.accuracy ? ` (${formatAccuracy(current.accuracy)})` : ""} — เลือกตำแหน่งใหม่ด้วยวิธีด้านบน` : "ยังไม่ได้เลือกตำแหน่ง"}</p>
      )}

      {allowNote && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">หมายเหตุ (ไม่บังคับ)
          <input className="field-input font-normal" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น บ้านหลังที่ 2 ในซอย" />
        </label>
      )}

      {err && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-900">{err}</p>}

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {onRemove && current && (confirmRemove ? (
          <span className="flex flex-wrap items-center gap-2">
            <Button variant="danger" size="sm" disabled={busy} onClick={remove}>ยืนยันลบหมุด</Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(false)}>ไม่ลบ</Button>
          </span>
        ) : (
          <Button variant="ghost" size="sm" className="!text-red-700" onClick={() => setConfirmRemove(true)}><Trash size={18} /> ลบหมุด</Button>
        ))}
        <span className="flex-1" />
        <Button variant="secondary" onClick={onClose}>ยกเลิก</Button>
        <Button disabled={!point || busy} onClick={save}>{busy ? "กำลังบันทึก…" : current ? "บันทึกทับตำแหน่งเดิม" : "ยืนยันบันทึก"}</Button>
      </div>
    </div>
  );
}
