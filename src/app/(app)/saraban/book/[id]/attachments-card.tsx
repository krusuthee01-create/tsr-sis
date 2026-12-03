"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileDoc, FileImage, FilePdf, FileXls, Paperclip, Plus } from "@phosphor-icons/react";
import { Button, Card, SectionTitle } from "@/components/ui";
import { useToast } from "@/components/toast";
import { withBase } from "@/lib/base-path";
import { formatThaiDateTime } from "@/lib/thai-date";
import { ATTACH_ACCEPT, attachmentMime, checkAttachments } from "@/lib/saraban/attachments";
import type { BookFile } from "@/lib/saraban/book";
import { uploadAttachments } from "../../upload";

function fmtSize(n: number) {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

function FileIcon({ name }: { name: string }) {
  const mime = attachmentMime(name) ?? "application/pdf";
  const cls = "shrink-0";
  if (mime.startsWith("image/")) return <FileImage size={26} weight="duotone" className={`${cls} text-sky-700`} aria-hidden />;
  if (mime.includes("word")) return <FileDoc size={26} weight="duotone" className={`${cls} text-blue-700`} aria-hidden />;
  if (mime.includes("excel") || mime.includes("sheet")) return <FileXls size={26} weight="duotone" className={`${cls} text-green-700`} aria-hidden />;
  return <FilePdf size={26} weight="duotone" className={`${cls} text-red-600`} aria-hidden />;
}

/**
 * สิ่งที่ส่งมาด้วย (คำสั่ง แบบฟอร์ม ภาพ ฯลฯ): รายการไฟล์ให้เปิด/ดาวน์โหลด
 * ผู้มีสิทธิ์ (saraban_can_upload 'attachment') เพิ่มได้ครั้งละหลายไฟล์ · ไฟล์ที่ล้มเหลวลองใหม่เฉพาะไฟล์นั้น
 */
export function AttachmentsCard({ bookId, files, canAttach }: { bookId: string; files: BookFile[]; canAttach: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ file: File; error: string }[]>([]);
  const list = files.filter((f) => f.kind === "attachment").sort((a, b) => a.created_at.localeCompare(b.created_at));
  if (list.length === 0 && !canAttach) return null;

  async function upload(chosen: File[]) {
    if (chosen.length === 0 || progress) return;
    const check = checkAttachments(chosen.map((f) => ({ name: f.name, size: f.size })));
    if (!check.ok) return toast(check.error, "error");
    setProgress(`กำลังอัปโหลด 0/${chosen.length}`);
    const r = await uploadAttachments(bookId, chosen, (d, n) => setProgress(`กำลังอัปโหลด ${d}/${n}`));
    setProgress(null);
    setFailed(r.failed);
    if (r.failed.length === 0) toast(`เพิ่มสิ่งที่ส่งมาด้วย ${chosen.length} ไฟล์แล้ว`);
    else toast(`อัปโหลดไม่สำเร็จ ${r.failed.length} ไฟล์ กด "ลองใหม่"`, "error");
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-3">
      <SectionTitle>
        <span className="inline-flex items-center gap-2"><Paperclip size={20} aria-hidden /> สิ่งที่ส่งมาด้วย ({list.length})</span>
      </SectionTitle>
      {list.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-muted">ยังไม่มีไฟล์ที่ส่งมาด้วย</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {list.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-slate-50">
              <FileIcon name={f.name} />
              <div className="min-w-0 flex-1">
                <a href={withBase(`/saraban/api/file/${f.id}`)} target="_blank" rel="noopener" className="flex min-h-11 items-center break-words font-semibold text-navy-700 underline-offset-2 hover:underline">{f.name}</a>
                <span className="text-sm text-muted">{fmtSize(f.size_bytes)} · {formatThaiDateTime(f.created_at)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {failed.length > 0 && (
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
          <p className="font-semibold">อัปโหลดไม่สำเร็จ {failed.length} ไฟล์</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            {failed.map((x, i) => <li key={i}><span className="font-semibold">{x.file.name}</span> · {x.error}</li>)}
          </ul>
          <Button variant="secondary" className="mt-2" disabled={!!progress} onClick={() => upload(failed.map((x) => x.file))}>ลองใหม่</Button>
        </div>
      )}
      {canAttach && (
        <>
          <label htmlFor="saraban-add-attachments" className="sr-only">เลือกไฟล์ที่ส่งมาด้วย</label>
          <input ref={input} id="saraban-add-attachments" type="file" multiple accept={ATTACH_ACCEPT} className="sr-only" disabled={!!progress}
            onChange={(e) => { const chosen = [...(e.target.files ?? [])]; if (input.current) input.current.value = ""; void upload(chosen); }} />
          <Button variant="secondary" disabled={!!progress} onClick={() => input.current?.click()} className="self-start">
            <Plus size={20} weight="bold" /> {progress ?? "เพิ่มไฟล์ที่ส่งมาด้วย"}
          </Button>
          <p className="text-sm text-muted">PDF รูปภาพ (JPG/PNG) Word หรือ Excel · ไฟล์ละไม่เกิน 30 MB · เลือกได้ครั้งละ 10 ไฟล์</p>
        </>
      )}
    </Card>
  );
}
