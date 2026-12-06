import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { DriveSetupError, streamFile } from "@/lib/saraban/drive";
import { relativeRedirect } from "@/lib/relative-redirect";
import { isToken, tokenHash, watermarkPdf } from "@/lib/research/watermark";
import { legacyDownloadUrl } from "@/lib/work";

export const dynamic = "force-dynamic";
const MAX_BYTES = 40 * 1024 * 1024;

/**
 * ดาวน์โหลดไฟล์วิจัยจากลิงก์ติดตามคำขอที่อนุมัติแล้ว (ภายใน 7 วัน ไม่เกิน 5 ครั้ง)
 * ไฟล์ใน Drive ของโรงเรียน หรือไฟล์ระบบเดิม (ลิงก์ Drive/Docs ที่แชร์ไว้) → ประทับลายน้ำเลขอ้างอิงทุกหน้า
 * ไม่เปิดเผยลิงก์ต้นฉบับ (ยกเว้นดึงไฟล์ระบบเดิมไม่ได้ — ส่งต่อไปลิงก์เดิมเป็นทางสำรอง)
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isToken(token)) return relativeRedirect("/research?missing=1");
  const back = () => relativeRedirect(`/research/request/${token}?err=1`);
  const admin = supabaseAdmin();
  const { data, error } = await admin.rpc("research_request_consume", { p_hash: tokenHash(token) });
  if (error) console.error("research_request_consume", error.message);
  const row = ((data ?? []) as { submission_id: string; ref: string; media_url: string | null; title: string }[])[0];
  if (!row) return back();

  const date = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const filename = `${row.title.replace(/[\\/:*?"<>|]/g, " ").slice(0, 80).trim() || "research"} (${row.ref}).pdf`;
  let bytes: Uint8Array | null = null;
  let fallback: string | null = null;

  const { data: files } = await admin.from("work_files").select("drive_file_id, external_url, name").eq("submission_id", row.submission_id).order("created_at");
  const list = (files ?? []) as { drive_file_id: string | null; external_url: string | null; name: string }[];
  const own = list.find((f) => f.drive_file_id && /\.pdf$/i.test(f.name)) ?? list.find((f) => f.drive_file_id);
  if (own?.drive_file_id) {
    const res = await streamFile(own.drive_file_id).catch((e) => { console.error("research file", e instanceof DriveSetupError ? e.message : e); return null; });
    if (res?.ok) bytes = new Uint8Array(await res.arrayBuffer());
  } else {
    // ไฟล์ระบบเดิม: ดึงจากลิงก์ที่แชร์ไว้ (Drive → ดาวน์โหลดตรง · Google Docs/Slides → ส่งออก PDF)
    const src = row.media_url ?? list.find((f) => f.external_url)?.external_url ?? null;
    fallback = src;
    const dl = legacyDownloadUrl(src);
    if (dl) {
      const res = await fetch(dl, { redirect: "follow", signal: AbortSignal.timeout(30_000) }).catch(() => null);
      const len = Number(res?.headers.get("content-length") ?? 0);
      if (res?.ok && len <= MAX_BYTES) {
        const buf = new Uint8Array(await res.arrayBuffer());
        if (isPdf(buf)) bytes = buf;
      }
    }
  }

  if (!bytes || !isPdf(bytes)) {
    if (fallback && /^https:\/\/(drive|docs)\.google\.com\//.test(fallback)) return NextResponse.redirect(fallback, 302);
    return back();
  }
  let out: Uint8Array = bytes;
  try {
    out = await watermarkPdf(bytes, { ref: row.ref, date });
  } catch (e) {
    console.error("research watermark", (e as Error).message); // PDF ที่เข้ารหัส/เสีย: ส่งไฟล์เดิม (บันทึกการดาวน์โหลดไว้แล้ว)
  }
  return new Response(new Blob([out as BlobPart], { type: "application/pdf" }), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="research-${row.ref}.pdf"; filename*=UTF-8''${rfc5987(filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const isPdf = (b: Uint8Array) => b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;

/** filename* ตาม RFC 5987 — Chromium ไม่รับ ( ) ' * ที่ไม่ได้เข้ารหัส */
function rfc5987(s: string) {
  return encodeURIComponent(s).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}
