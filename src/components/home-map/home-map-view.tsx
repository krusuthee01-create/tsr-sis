"use client";
// แท็บ "แผนที่บ้าน" ในเมนูดูแลช่วยเหลือ: สรุป + แผนที่ (ถนน/ดาวเทียม รวมกลุ่มหมุด) + การ์ดหมุด + รายการยังไม่ปักหมุด
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type * as Leaflet from "leaflet";
import {
  Stack, Buildings, Crosshair, TextAa, CornersOut, X, NavigationArrow, House, MapPin, UserCircle, ArrowClockwise, MagnifyingGlass,
} from "@phosphor-icons/react";
import { Badge, Button, Card } from "@/components/ui";
import { fullName } from "@/lib/domain";
import { formatThaiDate } from "@/lib/thai-date";
import {
  HOME_SOURCE, HOME_STATUS, directionsUrl, distanceM, formatAccuracy, formatDistance, geoErrorText,
  type HomeSource, type HomeStatus, type LatLng,
} from "@/lib/geo";
import { LAYERS, THAILAND_VIEW, divIcon, houseSvg, destroyMap, loadLeaflet, schoolSvg, type LayerId } from "./leaflet";
import { HomePinDialog, type HomeTarget } from "./home-pin-dialog";

export type HomeRow = {
  student_id: string; classroom_id: number; grade: string; room: number; number: number | null;
  student_code: string | null; prefix: string | null; first_name: string; last_name: string;
  latitude: number | null; longitude: number | null; accuracy_m: number | null; source: HomeSource | null; note: string | null;
  updated_at: string | null; status: HomeStatus; last_visit: string | null; can_edit: boolean;
};

type Lf = { L: typeof Leaflet; map: Leaflet.Map; tiles: Leaflet.TileLayer; cluster: Leaflet.MarkerClusterGroup; me?: Leaflet.LayerGroup };
const STATUSES: HomeStatus[] = ["follow", "visited", "pending"];

export function HomeMapView({ rows, school, isAdmin, roomName }: { rows: HomeRow[]; school: LatLng | null; isAdmin: boolean; roomName: string }) {
  const router = useRouter();
  const mapEl = useRef<HTMLDivElement>(null);
  const lf = useRef<Lf | null>(null);
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState(false);
  const [tileErr, setTileErr] = useState(false);
  const [layer, setLayer] = useState<LayerId>("street");
  const [names, setNames] = useState(false);
  const [filter, setFilter] = useState<HomeStatus | "all">("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [target, setTarget] = useState<HomeTarget | null>(null);
  const [meMsg, setMeMsg] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  const pinned = rows.filter((r) => r.latitude != null && r.longitude != null);
  const unpinned = rows.filter((r) => r.latitude == null);
  const visited = rows.filter((r) => r.last_visit).length;
  const count = (s: HomeStatus) => rows.filter((r) => r.status === s).length;
  const term = q.trim().toLowerCase();
  const match = (r: HomeRow) => (filter === "all" || r.status === filter)
    && (!term || `${r.first_name} ${r.last_name} ${r.student_code ?? ""}`.toLowerCase().includes(term));
  const shown = useMemo(() => pinned.filter(match), [rows, filter, term]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = rows.find((r) => r.student_id === selected) ?? null;

  // สร้างแผนที่
  useEffect(() => {
    let dead = false;
    setLoadErr(false);
    loadLeaflet().then((L) => {
      if (dead || !mapEl.current) return;
      const map = L.map(mapEl.current, { zoomControl: true });
      map.attributionControl.setPrefix(false);
      const tiles = L.tileLayer(LAYERS.street.url, { attribution: LAYERS.street.attribution, maxZoom: LAYERS.street.maxZoom }).addTo(map);
      let ok = 0, bad = 0;
      tiles.on("tileload", () => { ok++; setTileErr(false); });
      tiles.on("tileerror", () => { bad++; if (bad >= 4 && ok === 0) setTileErr(true); });
      const cluster = L.markerClusterGroup({
        showCoverageOnHover: false, maxClusterRadius: 45, spiderfyOnMaxZoom: true,
        iconCreateFunction: (c) => {
          const kids = c.getAllChildMarkers() as (Leaflet.Marker & { options: { status?: HomeStatus } })[];
          // วงแหวนแบ่งสัดส่วนสถานะของบ้านในกลุ่ม — เห็นบ้าน "ต้องติดตาม" ก่อนซูมเข้า
          let at = 0;
          const stops = STATUSES.map((st) => {
            const n = kids.filter((m) => m.options.status === st).length;
            const from = at; at += (n / kids.length) * 100;
            return `${HOME_STATUS[st].color} ${from}% ${at}%`;
          }).join(",");
          const follow = kids.filter((m) => m.options.status === "follow").length;
          return L.divIcon({
            html: `<span class="tsr-cluster" title="${c.getChildCount()} หลัง${follow ? ` · ต้องติดตาม ${follow}` : ""}" style="background:conic-gradient(${stops})"><b>${c.getChildCount()}</b></span>`,
            className: "tsr-pin", iconSize: [46, 46],
          });
        },
      }).addTo(map);
      if (school) L.marker([school.lat, school.lng], { icon: divIcon(L, schoolSvg(), 48, 56), title: "โรงเรียน", zIndexOffset: 1000, keyboard: false })
        .bindTooltip("โรงเรียน").addTo(map);
      map.on("click", () => setSelected(null));
      lf.current = { L, map, tiles, cluster };
      setReady(true);
      setTimeout(() => map.invalidateSize(), 50);
    }).catch(() => setLoadErr(true));
    return () => { dead = true; const m = lf.current; if (m) { m.cluster.clearLayers(); destroyMap(m.map); } lf.current = null; setReady(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retry]);

  // มุมมองเริ่มต้น: โรงเรียน → ทุกหมุด → ประเทศไทย
  const viewed = useRef(false);
  useEffect(() => {
    if (!ready || viewed.current) return;
    viewed.current = true;
    const m = lf.current!;
    if (school) m.map.setView([school.lat, school.lng], 14);
    else if (pinned.length) fitAll();
    else m.map.setView(THAILAND_VIEW.center, THAILAND_VIEW.zoom);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // หมุดบ้าน
  useEffect(() => {
    const m = lf.current;
    if (!ready || !m) return;
    m.cluster.clearLayers();
    for (const r of shown) {
      const name = fullName(r, false);
      const mk = m.L.marker([Number(r.latitude), Number(r.longitude)], {
        icon: divIcon(m.L, houseSvg(r.status, { selected: r.student_id === selected }), 36, 44),
        title: `${name} · ${HOME_STATUS[r.status].label}`, alt: name, status: r.status,
        zIndexOffset: r.status === "follow" ? 600 : 0,
      } as Leaflet.MarkerOptions & { status: HomeStatus });
      mk.bindTooltip(`${r.number ? `${r.number}. ` : ""}${r.first_name}`, { permanent: names, direction: "top", className: "tsr-tip" });
      mk.on("click", () => setSelected(r.student_id));
      m.cluster.addLayer(mk);
    }
  }, [ready, shown, names, selected]);

  // สลับชั้นแผนที่
  useEffect(() => {
    const m = lf.current;
    if (!ready || !m) return;
    m.tiles.setUrl(LAYERS[layer].url);
    m.map.attributionControl.removeAttribution(LAYERS[layer === "street" ? "satellite" : "street"].attribution);
    m.map.attributionControl.addAttribution(LAYERS[layer].attribution);
  }, [ready, layer]);

  function fitAll() {
    const m = lf.current;
    if (!m) return;
    const pts: [number, number][] = shown.map((r) => [Number(r.latitude), Number(r.longitude)]);
    if (school) pts.push([school.lat, school.lng]);
    if (!pts.length) return;
    if (pts.length === 1) m.map.setView(pts[0], 16);
    else m.map.fitBounds(m.L.latLngBounds(pts), { paddingTopLeft: [50, 80], paddingBottomRight: [70, 40], maxZoom: 17 });
  }
  function toSchool() { if (school) lf.current?.map.setView([school.lat, school.lng], 16); }
  function myLocation() {
    const m = lf.current;
    if (!m) return;
    if (!("geolocation" in navigator)) { setMeMsg("อุปกรณ์นี้ไม่รองรับการระบุตำแหน่ง"); return; }
    setMeMsg("กำลังหาตำแหน่งของคุณ…");
    navigator.geolocation.getCurrentPosition((p) => {
      setMeMsg(null);
      m.me?.remove();
      const ll: [number, number] = [p.coords.latitude, p.coords.longitude];
      // แสดงชั่วคราวเท่านั้น ไม่บันทึก
      m.me = m.L.layerGroup([
        m.L.circle(ll, { radius: p.coords.accuracy, color: "#2563EB", weight: 1, fillOpacity: 0.1, interactive: false }),
        m.L.circleMarker(ll, { radius: 8, color: "#fff", weight: 3, fillColor: "#2563EB", fillOpacity: 1 }).bindTooltip("ตำแหน่งของฉัน (ไม่บันทึก)"),
      ]).addTo(m.map);
      m.map.setView(ll, 17);
    }, (e) => setMeMsg(geoErrorText(e.code)), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  }
  const open = (r: HomeRow, mode: HomeTarget["mode"], autoGps = false) => setTarget({
    studentId: r.student_id, name: fullName(r, true), room: roomName, mode, autoGps,
    current: r.latitude != null ? { lat: Number(r.latitude), lng: Number(r.longitude), accuracy: r.accuracy_m, note: r.note } : null,
  });

  const ctrl = "flex size-11 items-center justify-center rounded-xl bg-white text-slate-800 shadow-md hover:bg-slate-50 disabled:text-slate-300";
  const pct = rows.length ? Math.round((visited / rows.length) * 100) : 0;

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-[var(--radius-card)] bg-white p-3 shadow-[0_2px_12px_rgba(30,58,138,0.07)] md:p-4" aria-label="สถานะการเยี่ยมบ้าน">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className="font-display text-xl font-bold text-ink">เยี่ยมแล้ว {visited} จาก {rows.length} คน <span className="text-base font-semibold text-green-800">({pct}%)</span></p>
          <p className="text-sm text-muted">ปักหมุดแล้ว {pinned.length}/{rows.length} · ยังไม่ปักหมุด {unpinned.length}</p>
        </div>
        {/* แถบสัดส่วนสถานะ: 3 สถานะไม่ซ้อนกัน รวม = นักเรียนทั้งห้อง */}
        <div className="mt-2 flex h-3 overflow-hidden rounded-full bg-slate-100" role="img"
          aria-label={STATUSES.map((s) => `${HOME_STATUS[s].label} ${count(s)} คน`).join(" ")}>
          {STATUSES.map((s) => count(s) > 0 && (
            <span key={s} className="h-full border-r-2 border-white last:border-r-0" style={{ width: `${(count(s) / rows.length) * 100}%`, background: HOME_STATUS[s].color }} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="แสดงบนแผนที่ตามสถานะ (คำอธิบายสัญลักษณ์)">
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}
              className={`min-h-11 rounded-xl px-3 text-sm font-semibold ${filter === "all" ? "bg-navy-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>ทั้งหมด {rows.length}</button>
            {STATUSES.map((s) => (
              <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(filter === s ? "all" : s)}
                className={`flex min-h-11 items-center gap-1.5 rounded-xl border-[1.5px] pl-1.5 pr-3 text-sm font-semibold ${filter === s ? "border-navy-700 bg-navy-50 text-navy-900" : "border-transparent bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>
                <span className="inline-block h-[28px] w-[23px]" aria-hidden dangerouslySetInnerHTML={{ __html: houseSvg(s).replace('width="36" height="44"', 'width="23" height="28"') }} />
                {HOME_STATUS[s].label} <span className="tabular-nums">{count(s)}</span>
              </button>
            ))}
            <span className="flex min-h-11 items-center gap-1.5 px-2 text-sm text-muted">
              <span className="inline-block h-[28px] w-[24px]" aria-hidden dangerouslySetInnerHTML={{ __html: schoolSvg().replace('width="48" height="56"', 'width="24" height="28"') }} />โรงเรียน
            </span>
          </div>
          <label className="relative w-full lg:ml-auto lg:w-64">
            <span className="sr-only">ค้นหาชื่อหรือเลขประจำตัว</span>
            <MagnifyingGlass size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
            <input className="field-input w-full pl-9" placeholder="ค้นหาชื่อ / เลขประจำตัว" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
      </section>

      {!school && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          ยังไม่ได้ตั้งตำแหน่งโรงเรียน แผนที่จึงซูมให้เห็นทุกหมุดแทน{" "}
          {isAdmin ? <Link className="font-semibold underline" href="/settings?s=school">ไปตั้งตำแหน่งโรงเรียน</Link> : "แจ้งผู้ดูแลระบบให้ตั้งที่ ตั้งค่าระบบ › ข้อมูลโรงเรียน"}
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="relative isolate overflow-hidden rounded-[var(--radius-card)] border border-line bg-slate-100">
          <div ref={mapEl} className="h-[65vh] min-h-[22rem] w-full" role="region" aria-label={`แผนที่บ้านนักเรียน ${roomName}`} />
          {(loadErr || tileErr) && (
            <div className="absolute inset-x-3 top-3 z-[600] flex flex-wrap items-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm shadow-lg" role="alert">
              <span className="flex-1">โหลดแผนที่ไม่ได้ ตรวจสอบสัญญาณอินเทอร์เน็ต</span>
              <Button size="sm" variant="secondary" onClick={() => { setTileErr(false); if (loadErr) setRetry((n) => n + 1); else lf.current?.tiles.redraw(); }}><ArrowClockwise size={18} /> ลองใหม่</Button>
            </div>
          )}
          <div className="absolute right-2 top-2 z-[500] flex flex-col gap-2">
            <button type="button" className={ctrl} onClick={() => setLayer(layer === "street" ? "satellite" : "street")} aria-label={`สลับเป็น${LAYERS[layer === "street" ? "satellite" : "street"].label}`} title={`สลับเป็น${LAYERS[layer === "street" ? "satellite" : "street"].label}`}><Stack size={22} weight="bold" /></button>
            <button type="button" className={ctrl} onClick={toSchool} disabled={!school} aria-label="กลับโรงเรียน" title="กลับโรงเรียน"><Buildings size={22} weight="bold" /></button>
            <button type="button" className={ctrl} onClick={myLocation} aria-label="ตำแหน่งของฉัน (ไม่บันทึก)" title="ตำแหน่งของฉัน (ไม่บันทึก)"><Crosshair size={22} weight="bold" /></button>
            <button type="button" className={ctrl} onClick={() => setNames(!names)} aria-pressed={names} aria-label={names ? "ซ่อนชื่อ" : "แสดงชื่อ"} title={names ? "ซ่อนชื่อ" : "แสดงชื่อ"}><TextAa size={22} weight={names ? "fill" : "bold"} /></button>
            <button type="button" className={ctrl} onClick={fitAll} aria-label="ดูทุกหมุด" title="ดูทุกหมุด"><CornersOut size={22} weight="bold" /></button>
          </div>
          {meMsg && <p className="absolute inset-x-14 top-3 z-[550] rounded-xl bg-white px-3 py-2 text-center text-sm shadow" role="status">{meMsg}</p>}
          {sel && <PinCard r={sel} school={school} onClose={() => setSelected(null)} onPin={open} />}
        </div>

        <Card className="flex max-h-[65vh] flex-col p-0 md:p-0">
          <p className="border-b border-line px-4 py-3 font-semibold">ยังไม่ปักหมุด {unpinned.length} คน</p>
          {unpinned.length ? (
            <ul className="divide-y divide-slate-100 overflow-y-auto">
              {unpinned.filter(match).map((r) => (
                <li key={r.student_id} className="flex items-center gap-2 px-4 py-2">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-semibold">{r.number ?? "-"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{fullName(r, true)}</span>
                    <span className="flex items-center gap-1 text-xs text-muted"><span className="size-2 rounded-full" style={{ background: HOME_STATUS[r.status].color }} aria-hidden />{HOME_STATUS[r.status].label}</span>
                  </span>
                  {r.can_edit && <Button size="sm" variant="secondary" onClick={() => open(r, "gps")}><MapPin size={18} weight="bold" /> ปักหมุด</Button>}
                </li>
              ))}
            </ul>
          ) : <p className="px-4 py-6 text-center text-sm text-muted">ปักหมุดครบทุกคนแล้ว</p>}
          <p className="mt-auto border-t border-line px-4 py-2 text-xs text-muted">พิกัดบ้านเห็นเฉพาะครูที่ปรึกษา งานแนะแนว ผู้บริหาร และผู้ดูแลระบบ</p>
        </Card>
      </div>

      <HomePinDialog target={target} school={school} onClose={() => setTarget(null)} onSaved={() => router.refresh()} />
    </div>
  );
}

function PinCard({ r, school, onClose, onPin }: { r: HomeRow; school: LatLng | null; onClose: () => void; onPin: (r: HomeRow, mode: HomeTarget["mode"], autoGps?: boolean) => void }) {
  const p = { lat: Number(r.latitude), lng: Number(r.longitude) };
  const st = HOME_STATUS[r.status];
  return (
    <div className="absolute inset-x-2 bottom-6 z-[600] rounded-2xl border-t-[5px] bg-white p-3 shadow-xl md:left-auto md:w-[24rem]" style={{ borderTopColor: st.color }} role="dialog" aria-label={`ข้อมูลหมุดบ้าน ${r.first_name}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{r.number ? `${r.number}. ` : ""}{fullName(r, true)}</p>
          <p className="flex flex-wrap items-center gap-1.5 pt-0.5 text-sm">
            <Badge tone={r.status === "follow" ? "red" : r.status === "visited" ? "green" : "amber"}>{st.label}</Badge>
            <span className="text-muted">{r.last_visit ? `เยี่ยมล่าสุด ${formatThaiDate(r.last_visit)}` : "ยังไม่ได้เยี่ยมปีนี้"}</span>
          </p>
          <p className="pt-1 text-xs text-muted">
            {r.source ? HOME_SOURCE[r.source] : ""}{r.accuracy_m != null ? ` ${formatAccuracy(r.accuracy_m)}` : ""}
            {r.updated_at ? ` · ${formatThaiDate(r.updated_at.slice(0, 10))}` : ""}
            {school ? ` · ห่างโรงเรียน ${formatDistance(distanceM(school, p))} (เส้นตรง)` : ""}
          </p>
          {r.note && <p className="pt-1 text-sm">{r.note}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="ปิด" className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-slate-100"><X size={20} /></button>
      </div>
      <div className="grid grid-cols-2 gap-1.5 pt-2">
        <a className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-navy-700 px-3 text-sm font-semibold text-white" href={directionsUrl(p)} target="_blank" rel="noopener noreferrer"><NavigationArrow size={18} weight="fill" /> นำทาง</a>
        {r.can_edit && <Link className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-slate-300 px-3 text-sm font-semibold" href={`/care/visit/${r.student_id}`}><House size={18} weight="bold" /> บันทึกเยี่ยมบ้าน</Link>}
        {r.can_edit && <button type="button" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-slate-300 px-3 text-sm font-semibold" onClick={() => onPin(r, "map")}><MapPin size={18} weight="bold" /> ย้ายหมุด</button>}
        {r.can_edit && <button type="button" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-slate-300 px-3 text-sm font-semibold" onClick={() => onPin(r, "gps", true)}><Crosshair size={18} weight="bold" /> พิกัด ณ จุดที่ยืน</button>}
        <Link className="col-span-2 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-navy-700 hover:bg-navy-50" href={`/students/${r.student_id}`}><UserCircle size={18} weight="bold" /> ดูข้อมูลนักเรียน</Link>
      </div>
    </div>
  );
}
