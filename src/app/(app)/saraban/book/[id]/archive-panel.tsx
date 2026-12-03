"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowCounterClockwise, FolderSimple } from "@phosphor-icons/react";
import { Button, Card } from "@/components/ui";
import { useToast } from "@/components/toast";
import { formatThaiDate, formatThaiDateTime } from "@/lib/thai-date";
import { CATEGORIES, CATEGORY_LABEL, isCategory, type Category } from "@/lib/saraban/types";
import { autoCloseOn, type BookDetail } from "@/lib/saraban/book";
import { archiveBooks, reopenBook, setCategory } from "../../actions";

/** แฟ้มจัดเก็บของหนังสือ: กลุ่มงาน จัดเก็บเอง นำกลับมาดำเนินการ (ผอ./ธุรการ) — คนอื่นเห็นเฉพาะข้อมูล */
export function ArchivePanel({ detail, isOffice }: { detail: BookDetail; isOffice: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const { book, recipients, actions } = detail;
  const current = isCategory(book.category) ? book.category : null;
  const [cat, setCat] = useState<Category | null>(current);
  const [busy, setBusy] = useState(false);
  const closed = book.status === "closed";
  const auto = autoCloseOn(book, recipients, actions);
  const read = recipients.filter((r) => r.read_at).length;
  const lastClose = [...actions].reverse().find((a) => a.action === "archive" || a.action === "close");

  if (!isOffice) {
    if (!closed && !current) return null;
    return (
      <Card className="flex flex-col gap-1 text-[0.9375rem]">
        <p className="flex items-center gap-2 font-semibold"><FolderSimple size={20} weight="bold" className="text-green-700" aria-hidden />
          {closed ? "อยู่ในแฟ้มจัดเก็บ" : "แฟ้มจัดเก็บ"}{current ? ` · ${CATEGORY_LABEL[current]}` : ""}</p>
        {closed && book.closed_at && <p className="text-sm text-muted">จัดเก็บเมื่อ {formatThaiDateTime(book.closed_at)}</p>}
        {!closed && auto && <p className="text-sm text-muted">ระบบจะจัดเก็บเองวันที่ {formatThaiDate(auto)}</p>}
      </Card>
    );
  }

  async function run<T extends { ok: true } | { ok: false; error: string }>(p: Promise<T>, done: string) {
    setBusy(true);
    const res = await p;
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    toast(done, "success");
    router.refresh();
  }

  async function changeCategory(c: Category) {
    setCat(c);
    // จัดเก็บแล้ว หรือยังไม่จัดเก็บ: บันทึกทันทีที่เลือก
    if (c !== current) await run(setCategory([book.id], c), `กำหนดกลุ่มงาน "${CATEGORY_LABEL[c]}" แล้ว`);
  }

  async function archive() {
    if (busy) return;
    if (cat && cat !== current) {
      const r = await setCategory([book.id], cat);
      if (!r.ok) return toast(r.error, "error");
    }
    await run(archiveBooks([book.id]), "จัดเก็บเข้าแฟ้มแล้ว");
  }

  async function reopen() {
    if (busy || !confirm("นำหนังสือนี้กลับมาดำเนินการ?\nหนังสือจะออกจากแฟ้มจัดเก็บ และระบบจะไม่จัดเก็บเรื่องนี้อัตโนมัติอีก")) return;
    await run(reopenBook(book.id, ""), "นำกลับมาดำเนินการแล้ว");
  }

  return (
    <Card className={`flex flex-col gap-3 border-[1.5px] ${closed ? "border-slate-200" : "border-green-300"}`}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <FolderSimple size={22} weight="bold" className="text-green-700" aria-hidden />
        {closed ? `อยู่ในแฟ้มจัดเก็บ${current ? ` · ${CATEGORY_LABEL[current]}` : ""}` : "จัดเก็บเข้าแฟ้ม"}
      </h2>
      {closed ? (
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
          จัดเก็บเมื่อ {book.closed_at ? formatThaiDateTime(book.closed_at) : "-"} · {lastClose?.actor_name ? `โดย ${lastClose.actor_name}` : "จัดเก็บอัตโนมัติ"}
        </p>
      ) : auto ? (
        <p className="rounded-xl bg-green-50 px-3 py-2 text-sm text-green-900">
          ผู้รับอ่านครบ {read}/{recipients.length} แล้ว · ถ้าไม่กด ระบบจัดเก็บเองวันที่ <b>{formatThaiDate(auto)}</b>
        </p>
      ) : recipients.length > 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm">ผู้รับอ่านแล้ว {read}/{recipients.length} · ระบบจัดเก็บเองเมื่ออ่านครบ 7 วัน หรือเลยกำหนดส่ง</p>
      ) : null}
      <fieldset className="flex flex-col gap-2" disabled={busy}>
        <legend className="mb-1.5 text-sm font-semibold">กลุ่มงาน (แฟ้ม) <span className="font-normal text-muted">(ธุรการกำหนดตอนลงรับ · แก้ได้)</span></legend>
        <div className="grid grid-cols-2 gap-2">
          {CATEGORIES.map((c) => (
            <label key={c} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-[1.5px] px-3 text-sm ${cat === c ? "border-2 border-navy-700 bg-navy-50 font-bold" : "border-slate-300"}`}>
              <input type="radio" name="book-category" className="size-[1.125rem]" checked={cat === c} onChange={() => changeCategory(c)} />
              {CATEGORY_LABEL[c]}
            </label>
          ))}
        </div>
        {!current && <p className="text-sm text-amber-900">ยังไม่กำหนดกลุ่มงาน — ถ้าจัดเก็บโดยไม่เลือก ระบบใส่หมวด &ldquo;อื่น ๆ&rdquo;</p>}
      </fieldset>
      {closed ? (
        <Button variant="secondary" size="lg" disabled={busy} onClick={reopen}>
          <ArrowCounterClockwise size={20} weight="bold" /> นำกลับมาดำเนินการ
        </Button>
      ) : (
        <Button variant="success" size="lg" disabled={busy} onClick={archive}>
          <FolderSimple size={20} weight="bold" /> จัดเก็บเข้าแฟ้ม
        </Button>
      )}
      <p className="text-xs text-muted">แสดงเฉพาะ ผอ. และธุรการ · ไฟล์ของหนังสือที่จัดเก็บแล้วย้ายไปโฟลเดอร์ &ldquo;แฟ้มจัดเก็บ&rdquo; บน Google Drive ตามปีและกลุ่มงาน</p>
    </Card>
  );
}
