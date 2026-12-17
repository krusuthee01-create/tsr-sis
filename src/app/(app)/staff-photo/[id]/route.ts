import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { streamFile } from "@/lib/saraban/drive";
import { isPhotoId, PHOTO_MAX_BYTES } from "@/lib/staff-photo";

// สำเนารูปบนดิสก์ของเซิร์ฟเวอร์: รหัสไฟล์ใหม่ทุกครั้งที่เปลี่ยนรูป จึงไม่ต้องตรวจว่าล้าสมัย (หายเมื่อ deploy ใหม่ก็ดึงจาก Drive ใหม่)
const CACHE_DIR = join(tmpdir(), "tsr-staff-photos");

function imageResponse(buf: Uint8Array) {
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(buf.byteLength),
      // private: แคชเฉพาะในเบราว์เซอร์ของผู้ใช้ ไม่ผ่าน proxy กลาง · immutable: รหัสไฟล์เปลี่ยนเมื่อเปลี่ยนรูป
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** รูปโปรไฟล์ครู — เฉพาะผู้เข้าสู่ระบบ (middleware) และต้องเป็นรูปที่ใช้อยู่ของบุคลากรคนใดคนหนึ่ง (อ่านผ่าน RLS) */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isPhotoId(id)) return NextResponse.json({ error: "ไม่พบรูป" }, { status: 404 });
  const sb = await supabaseServer();
  const { data: owner } = await sb.from("staff").select("id").eq("photo_file_id", id).limit(1).maybeSingle();
  if (!owner) return NextResponse.json({ error: "ไม่พบรูป" }, { status: 404 });

  const path = join(CACHE_DIR, `${id}.jpg`);
  const cached = await readFile(path).catch(() => null);
  if (cached) return imageResponse(cached);

  const upstream = await streamFile(id).catch((e) => {
    console.error("staff photo", e);
    return null;
  });
  if (!upstream?.ok) return NextResponse.json({ error: "เปิดรูปจาก Google Drive ไม่สำเร็จ" }, { status: upstream?.status === 404 ? 404 : 502 });
  const buf = new Uint8Array(await upstream.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > PHOTO_MAX_BYTES) return NextResponse.json({ error: "ไม่พบรูป" }, { status: 404 });
  // เขียนไฟล์ชั่วคราวแล้วเปลี่ยนชื่อ กันคำขอพร้อมกันอ่านไฟล์ที่เขียนไม่ครบ
  await mkdir(CACHE_DIR, { recursive: true })
    .then(() => writeFile(`${path}.${process.pid}.tmp`, buf))
    .then(() => rename(`${path}.${process.pid}.tmp`, path))
    .catch((e) => console.error("staff photo cache", e));
  return imageResponse(buf);
}
