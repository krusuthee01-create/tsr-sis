// คีย์ VAPID ฝั่งเบราว์เซอร์ (ฟังก์ชันล้วน ทดสอบด้วย node ได้)

/** คีย์ VAPID (base64url) → Uint8Array สำหรับ pushManager.subscribe */
export function vapidBytes(key: string): Uint8Array<ArrayBuffer> {
  const b64 = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * subscription เดิมสมัครด้วยคีย์เดียวกับเซิร์ฟเวอร์ตอนนี้หรือไม่ — คีย์เปลี่ยน (เช่นย้ายเซิร์ฟเวอร์) ส่งแจ้งเตือนไม่ผ่าน ต้องสมัครใหม่
 * เบราว์เซอร์ที่ไม่บอกคีย์ (null) ถือว่าตรง เพื่อไม่ให้สมัครใหม่วนซ้ำ
 */
export function keyMatches(subKey: ArrayBuffer | null | undefined, vapidKey: string): boolean {
  if (!subKey) return true;
  const a = new Uint8Array(subKey);
  const b = vapidBytes(vapidKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
