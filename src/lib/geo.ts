// พิกัดและระยะทาง สำหรับแผนที่ปักหมุดบ้านนักเรียน (ไม่ขึ้นกับเบราว์เซอร์)

export type LatLng = { lat: number; lng: number };
export type HomeStatus = "follow" | "visited" | "pending";
export type HomeSource = "gps" | "map" | "manual" | "visit";

// ช่วงพิกัดประเทศไทยโดยประมาณ (ตรงกับ geo_check ในฐานข้อมูล)
export const TH_BOUNDS = { latMin: 5.5, latMax: 20.5, lngMin: 97.3, lngMax: 105.7 };
// ความแม่นยำ GPS ที่ควรเตือน (เมตร)
export const ACCURACY_WARN_M = 50;

export const HOME_STATUS: Record<HomeStatus, { label: string; color: string; order: number }> = {
  follow: { label: "ต้องติดตามช่วยเหลือ", color: "#DC2626", order: 1 },
  visited: { label: "เยี่ยมแล้ว", color: "#16A34A", order: 2 },
  pending: { label: "รอเยี่ยม", color: "#CA8A04", order: 3 },
};

export const HOME_SOURCE: Record<HomeSource, string> = {
  gps: "GPS ณ จุดที่ยืน",
  map: "เลือกบนแผนที่",
  manual: "พิมพ์พิกัด",
  visit: "ตำแหน่งขณะเยี่ยมบ้าน",
};

export function inThailand(p: LatLng): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng)
    && p.lat >= TH_BOUNDS.latMin && p.lat <= TH_BOUNDS.latMax
    && p.lng >= TH_BOUNDS.lngMin && p.lng <= TH_BOUNDS.lngMax;
}

// ระยะเส้นตรง (เมตร) สูตร haversine
export function distanceM(a: LatLng, b: LatLng): number {
  const R = 6371008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// "ระยะเส้นตรง ~120 ม." / "~2.4 กม."
export function formatDistance(m: number): string {
  if (!Number.isFinite(m)) return "-";
  if (m < 1000) return `~${Math.round(m / 10) * 10 || Math.round(m)} ม.`;
  return `~${(m / 1000).toFixed(m < 10000 ? 1 : 0)} กม.`;
}

export function formatAccuracy(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(m)) return "";
  return `±${m < 10 ? m.toFixed(1).replace(/\.0$/, "") : Math.round(m)} ม.`;
}

export type ParseResult = { ok: true; point: LatLng } | { ok: false; error: string };

// แยกพิกัดจากข้อความที่วาง: "15.12, 104.3" · ลิงก์ Google Maps แบบ @lat,lng / ?q=lat,lng / !3dlat!4dlng
export function parseLatLng(input: string): ParseResult {
  const text = (input ?? "").trim();
  if (!text) return { ok: false, error: "กรุณาระบุพิกัด" };
  const num = "(-?\\d{1,3}(?:\\.\\d+)?)";
  const patterns = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`@${num},\\s*${num}`),
    new RegExp(`[?&](?:q|query|destination|ll)=${num}(?:,|%2C)\\s*${num}`, "i"),
    new RegExp(`^${num}\\s*[,\\s]\\s*${num}$`),
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const p = { lat: Number(m[1]), lng: Number(m[2]) };
    if (!inThailand(p)) {
      const swapped = { lat: p.lng, lng: p.lat };
      if (inThailand(swapped)) return { ok: false, error: "ละติจูดและลองจิจูดอาจสลับกัน (ละติจูดไทยอยู่ระหว่าง 5.5–20.5)" };
      return { ok: false, error: "พิกัดอยู่นอกประเทศไทย" };
    }
    return { ok: true, point: { lat: round6(p.lat), lng: round6(p.lng) } };
  }
  return { ok: false, error: "อ่านพิกัดไม่ได้ ใช้รูปแบบ 15.123456, 104.123456" };
}

export function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

// ลิงก์นำทาง: ส่งเฉพาะพิกัด ไม่ส่งชื่อนักเรียน
export function directionsUrl(p: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${round6(p.lat)},${round6(p.lng)}`;
}

// ข้อความจาก GeolocationPositionError.code
export function geoErrorText(code: number): string {
  if (code === 1) return "ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง เปิดสิทธิ์ตำแหน่งของเบราว์เซอร์ แล้วกดลองใหม่ หรือเลือกตำแหน่งบนแผนที่แทน";
  if (code === 2) return "หาตำแหน่งไม่ได้ ตรวจว่าเปิด GPS แล้ว ลองออกไปที่โล่ง หรือเลือกตำแหน่งบนแผนที่แทน";
  if (code === 3) return "หาตำแหน่งนานเกินไป กดลองใหม่ หรือเลือกตำแหน่งบนแผนที่แทน";
  return "หาตำแหน่งไม่ได้ ลองใหม่ หรือเลือกตำแหน่งบนแผนที่แทน";
}
