"use client";
// โหลด Leaflet เฉพาะหน้าที่มีแผนที่ (ฝั่งเบราว์เซอร์) · ไม่โหลดจาก CDN
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import type * as Leaflet from "leaflet";
import type { HomeStatus } from "@/lib/geo";
import { HOME_STATUS } from "@/lib/geo";

export type L = typeof Leaflet;
let loading: Promise<L> | null = null;

export function loadLeaflet(): Promise<L> {
  if (!loading) {
    loading = (async () => {
      const mod = await import("leaflet");
      const L = (mod.default ?? mod) as L;
      // leaflet.markercluster ขยาย L ที่เป็นตัวแปรส่วนกลาง
      (window as unknown as { L: L }).L = L;
      await import("leaflet.markercluster");
      return L;
    })();
    loading.catch(() => { loading = null; });
  }
  return loading;
}

export const LAYERS = {
  street: {
    label: "แผนที่ถนน",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">ผู้ร่วมพัฒนา OpenStreetMap</a>',
    maxZoom: 19,
  },
  satellite: {
    label: "ภาพดาวเทียม",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "ภาพ &copy; Esri และผู้ให้ข้อมูล (Maxar, Earthstar Geographics, GIS User Community)",
    maxZoom: 19,
  },
} as const;
export type LayerId = keyof typeof LAYERS;

// ไทยทั้งประเทศ (ใช้เมื่อยังไม่มีตำแหน่งโรงเรียนและยังไม่มีหมุด)
export const THAILAND_VIEW = { center: [13.4, 101.0] as [number, number], zoom: 6 };

const SYMBOL: Record<HomeStatus, string> = {
  // ! · ✓ · นาฬิกา
  follow: '<rect x="16.6" y="15" width="2.8" height="8" rx="1.4" fill="#fff"/><circle cx="18" cy="26.3" r="1.7" fill="#fff"/>',
  visited: '<path d="M12.6 21.2l3.8 3.8 7.2-7.6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  pending: '<circle cx="18" cy="21" r="6" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M18 17.6V21l2.4 1.6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>',
};

/** หมุดบ้าน: รูปบ้านสีตามสถานะ + สัญลักษณ์ (ไม่สื่อด้วยสีอย่างเดียว) */
export function houseSvg(status: HomeStatus, opts: { faded?: boolean; selected?: boolean } = {}): string {
  const c = HOME_STATUS[status].color;
  const ring = opts.selected ? '<path d="M18 1.5L1.5 15.5V36.5h33V15.5z" fill="none" stroke="#1E3A8A" stroke-width="3" stroke-linejoin="round"/>' : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="44" viewBox="0 0 36 44" style="opacity:${opts.faded ? 0.45 : 1};filter:drop-shadow(0 2px 2px rgba(15,23,42,.35))">
<path d="M18 3L3 16v19.5h11.5L18 42l3.5-6.5H33V16z" fill="${c}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>${ring}${SYMBOL[status]}</svg>`;
}

/** หมุดที่กำลังเลือก (หน้าต่างปักหมุด) */
export function pickSvg(color = "#1E3A8A", faded = false): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="44" viewBox="0 0 36 44" style="opacity:${faded ? 0.45 : 1};filter:drop-shadow(0 2px 2px rgba(15,23,42,.35))">
<path d="M18 3L3 16v19.5h11.5L18 42l3.5-6.5H33V16z" fill="${color}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
<rect x="14" y="21" width="8" height="10" rx="1" fill="#fff"/></svg>`;
}

/** หมุดโรงเรียน: อาคารมีธง สีน้ำเงินเข้ม ใหญ่กว่าบ้าน */
export function schoolSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="56" viewBox="0 0 48 56" style="filter:drop-shadow(0 2px 3px rgba(15,23,42,.4))">
<path d="M24 54l-7-8H5a3 3 0 01-3-3V17a3 3 0 013-3h38a3 3 0 013 3v26a3 3 0 01-3 3H31z" fill="#1E3A8A" stroke="#fff" stroke-width="2.2"/>
<path d="M24 4v12" stroke="#fff" stroke-width="2"/><path d="M24 4h9l-2.5 3 2.5 3h-9z" fill="#F59E0B"/>
<path d="M10 40V26l14-8 14 8v14z" fill="#fff"/><rect x="21" y="31" width="6" height="9" fill="#1E3A8A"/>
<rect x="13" y="29" width="4" height="4" fill="#1E3A8A"/><rect x="31" y="29" width="4" height="4" fill="#1E3A8A"/></svg>`;
}

export function divIcon(L: L, html: string, w: number, h: number) {
  return L.divIcon({ html, className: "tsr-pin", iconSize: [w, h], iconAnchor: [w / 2, h - 2], popupAnchor: [0, -h + 6], tooltipAnchor: [0, -h + 4] });
}

/** ปิดแผนที่อย่างปลอดภัย: Leaflet ตั้งเวลา _onZoomTransitionEnd 250ms ไว้โดยไม่ยกเลิกเมื่อ remove() — ปิดธงก่อนให้ตัวจับเวลาจบเงียบ ๆ */
export function destroyMap(map: Leaflet.Map | null | undefined) {
  if (!map) return;
  map.stop();
  (map as unknown as { _animatingZoom: boolean })._animatingZoom = false;
  map.off();
  map.remove();
}
