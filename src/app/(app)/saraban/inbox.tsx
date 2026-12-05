"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowCounterClockwise, CaretRight, CheckSquare, FolderSimple, LockSimple, MagnifyingGlass, Square, Tray, X } from "@phosphor-icons/react";
import { Button, Card, EmptyState, LinkTabs } from "@/components/ui";
import { useToast } from "@/components/toast";
import { CATEGORIES, CATEGORY_LABEL, STATUS_LABEL, URGENCY_LABEL, isCategory, type BookStatus, type Category, type Urgency } from "@/lib/saraban/types";
import type { InboxFilter } from "@/lib/saraban/inbox";
import { THAI_MONTHS, formatThaiDate, todayISO } from "@/lib/thai-date";
import { archiveBooks, loadInbox, reopenBook, setCategory, type InboxQuery, type InboxRow } from "./actions";

// สีป้ายตามชั้นความเร็ว: ปกติ เทา / ด่วน เหลือง / ด่วนมาก ส้ม / ด่วนที่สุด แดง
const URGENCY_STYLE: Record<Urgency, string> = {
  0: "bg-slate-100 text-slate-700",
  1: "bg-amber-100 text-amber-900",
  2: "bg-orange-100 text-orange-900",
  3: "bg-red-100 text-red-800",
};

// สีของแต่ละแฟ้ม (กลุ่มงาน)
export const CATEGORY_STYLE: Record<Category, { chip: string; tab: string }> = {
  academic: { chip: "bg-blue-100 text-navy-800", tab: "border-blue-200 bg-blue-50 text-navy-800" },
  budget: { chip: "bg-green-100 text-green-800", tab: "border-green-200 bg-green-50 text-green-800" },
  personnel: { chip: "bg-amber-100 text-amber-900", tab: "border-amber-200 bg-amber-50 text-amber-900" },
  general: { chip: "bg-sky-100 text-sky-900", tab: "border-sky-200 bg-sky-50 text-sky-900" },
  other: { chip: "bg-slate-100 text-slate-700", tab: "border-slate-200 bg-slate-50 text-slate-700" },
};

const EMPTY_TEXT: Record<InboxFilter, string> = {
  todo: "ไม่มีงานค้างของท่าน",
  active: "ไม่มีหนังสือที่กำลังดำเนินการ",
  assigned: "ยังไม่มีหนังสือที่มอบหมายแล้ว",
  all: "ยังไม่มีหนังสือ",
  unread: "อ่านหนังสือครบทุกฉบับแล้ว",
  mine: "ยังไม่มีบันทึกข้อความที่ท่านเขียน",
  archive: "ยังไม่มีหนังสือในแฟ้มนี้",
  uncategorized: "กำหนดกลุ่มงานครบทุกเรื่องแล้ว",
};

export type ArchiveView = {
  years: number[];
  year: number | null;
  month: number | null;
  category: string | null;
  counts: Record<string, number>;
};

function hrefFor(filter: InboxFilter, q: string, a?: { year?: number | null; month?: number | null; category?: string | null }) {
  const sp = new URLSearchParams({ f: filter });
  if (q) sp.set("q", q);
  if (a?.year != null) sp.set("y", String(a.year)); // 0 = ทุกปี
  if (a?.month) sp.set("m", String(a.month));
  if (a?.category) sp.set("c", a.category);
  return `/saraban?${sp}`;
}

export function Inbox({ rows, q, filter, offset, error, isOffice, uncategorized, archive }: {
  rows: InboxRow[]; q: string; filter: InboxFilter; offset: number; error: string | null;
  isOffice: boolean; uncategorized: number; archive: ArchiveView | null;
}) {
  const query: InboxQuery = { q, filter, year: archive?.year ?? null, month: archive?.month ?? null, category: archive?.category ?? null };
  return (
    <>
      <Card className="mb-3 flex flex-col gap-3">
        <SearchBox q={q} filter={filter} archive={archive} />
        <LinkTabs current={filter} tabs={[
          { id: "todo", label: "งานของฉัน", href: hrefFor("todo", q) },
          { id: "active", label: "กำลังดำเนินการ", href: hrefFor("active", q) },
          { id: "assigned", label: "การมอบหมายงาน", href: hrefFor("assigned", q) },
          { id: "unread", label: "ยังไม่อ่าน", href: hrefFor("unread", q) },
          { id: "mine", label: "บันทึกของฉัน", href: hrefFor("mine", q) },
          { id: "archive", label: "แฟ้มจัดเก็บ", href: hrefFor("archive", q) },
        ]} />
        {isOffice && uncategorized > 0 && filter !== "uncategorized" && (
          <Link href={hrefFor("uncategorized", q)}
            className="self-start rounded-full border-[1.5px] border-amber-500 bg-amber-50 px-4 py-2 text-sm font-bold text-amber-900 hover:bg-amber-100">
            ยังไม่กำหนดกลุ่มงาน · {uncategorized.toLocaleString("th-TH")}
          </Link>
        )}
        {filter === "uncategorized" && (
          <p className="text-sm text-amber-900">หนังสือที่ยังไม่มีกลุ่มงาน — เลือกหลายเรื่องแล้วกด &ldquo;กำหนดกลุ่มงาน&rdquo; ทีเดียว · ถ้าถึงวันจัดเก็บแล้วยังไม่กำหนด ระบบใส่หมวด &ldquo;อื่น ๆ&rdquo;</p>
        )}
        {archive && <ArchiveFilters q={q} archive={archive} />}
      </Card>
      {error && <p className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{error}</p>}
      {/* key: เปลี่ยนคำค้น/ตัวกรอง เริ่มรายการใหม่ (ช่องค้นหาไม่ถูกสร้างใหม่ จึงไม่หลุดโฟกัส) */}
      <BookList key={`${filter}|${q}|${offset}|${query.year}|${query.month}|${query.category}`}
        initial={rows} query={query} offset={offset} isOffice={isOffice} />
    </>
  );
}

/** ตัวกรองแฟ้มจัดเก็บ: ปี เดือน และหมวดแฟ้มพร้อมจำนวน */
function ArchiveFilters({ q, archive }: { q: string; archive: ArchiveView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = (a: Partial<ArchiveView>) =>
    startTransition(() => router.push(hrefFor("archive", q, { year: archive.year ?? 0, month: archive.month, category: archive.category, ...a }), { scroll: false }));
  const total = Object.values(archive.counts).reduce((a, b) => a + b, 0);
  const chips: { id: string | null; label: string; n: number; style: string }[] = [
    { id: null, label: "ทั้งหมด", n: total, style: "border-navy-200 bg-white text-navy-800" },
    ...CATEGORIES.map((c) => ({ id: c, label: CATEGORY_LABEL[c], n: archive.counts[c] ?? 0, style: CATEGORY_STYLE[c].tab })),
  ];
  if (archive.counts.none) chips.push({ id: "none", label: "ยังไม่กำหนด", n: archive.counts.none, style: "border-amber-300 bg-amber-50 text-amber-900" });

  return (
    <div className={`flex flex-col gap-3 ${pending ? "opacity-70" : ""}`}>
      <div className="flex flex-wrap gap-2">
        <label className="flex min-w-32 flex-1 flex-col gap-1 text-sm font-semibold sm:flex-none">
          ปี พ.ศ.
          <select className="field-input" value={archive.year ?? 0} onChange={(e) => go({ year: Number(e.target.value) })}>
            <option value={0}>ทุกปี</option>
            {archive.years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <label className="flex min-w-40 flex-[1.4] flex-col gap-1 text-sm font-semibold sm:flex-none">
          เดือนที่รับ
          <select className="field-input" value={archive.month ?? ""} onChange={(e) => go({ month: e.target.value ? Number(e.target.value) : null })}>
            <option value="">ทุกเดือน</option>
            {THAI_MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
        </label>
      </div>
      <div role="group" aria-label="หมวดแฟ้ม" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {chips.map((c) => {
          const on = (archive.category ?? null) === c.id;
          return (
            <button key={c.id ?? "all"} type="button" aria-pressed={on} onClick={() => go({ category: c.id })}
              className={`flex shrink-0 items-center gap-2 rounded-full border-[1.5px] px-4 py-2 text-sm font-bold ${on ? "border-navy-700 bg-navy-700 text-white" : c.style}`}>
              <span>{c.label}</span>
              <span className={`rounded-full px-2 text-xs ${on ? "bg-white/25" : "bg-white/80"}`}>{c.n.toLocaleString("th-TH")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** ช่องค้นหา: พิมพ์แล้วรอ 250ms ค่อยอัปเดต ?q= */
function SearchBox({ q, filter, archive }: { q: string; filter: InboxFilter; archive: ArchiveView | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState(q);
  const [pending, startTransition] = useTransition();
  const first = useRef(true);
  const pushed = useRef(q); // คำค้นล่าสุดที่ช่องนี้ส่งไปเอง

  // คำค้นเปลี่ยนจากที่อื่น (เช่น กดเมนูสารบรรณใหม่) → ให้ช่องตรงกับ URL
  useEffect(() => {
    if (q !== pushed.current) {
      pushed.current = q;
      setValue(q);
    }
  }, [q]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      const v = value.trim();
      if (v === pushed.current) return;
      pushed.current = v;
      const href = hrefFor(filter, v, archive ? { ...archive, year: archive.year ?? 0 } : undefined);
      startTransition(() => router.replace(`${pathname}${href.slice(href.indexOf("?"))}`, { scroll: false }));
    }, 250);
    return () => clearTimeout(t);
    // สั่งค้นเฉพาะเมื่อผู้ใช้พิมพ์ (filter อ่านค่าล่าสุดตอนครบเวลา)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="relative">
      <label htmlFor="saraban-q" className="sr-only">{filter === "archive" ? "ค้นหาในแฟ้ม" : "ค้นหาหนังสือ"}</label>
      <MagnifyingGlass size={20} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input id="saraban-q" type="search" value={value} onChange={(e) => setValue(e.target.value)} maxLength={200}
        className="field-input pl-10 pr-12" enterKeyHint="search"
        placeholder={filter === "archive" ? "ค้นหาในแฟ้ม: เลขรับ เลขที่หนังสือ เรื่อง หรือหน่วยงาน" : "ค้นหาเลขรับ เลขที่หนังสือ เรื่อง หรือหน่วยงาน"} />
      {pending ? (
        <span className="absolute right-3.5 top-1/2 size-5 -translate-y-1/2 animate-spin rounded-full border-2 border-sky-200 border-t-navy-700" role="status"><span className="sr-only">กำลังค้นหา</span></span>
      ) : value ? (
        <button type="button" aria-label="ล้างคำค้น" onClick={() => setValue("")}
          className="absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100">
          <X size={18} />
        </button>
      ) : null}
    </div>
  );
}

/** "พฤศจิกายน 2569" จากเวลารับ */
function monthHeading(receivedAt: string): string {
  const iso = todayISO(new Date(receivedAt));
  return `${THAI_MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(0, 4)) + 543}`;
}

function BookList({ initial, query, offset, isOffice }: { initial: InboxRow[]; query: InboxQuery; offset: number; isOffice: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkCat, setBulkCat] = useState<Category | "">("");
  const [working, setWorking] = useState(false);
  const filter = query.filter;
  const q = query.q;
  const isArchive = filter === "archive";
  const selectable = isOffice && !isArchive;
  const [removed, setRemoved] = useState(0);
  const total = Number(initial[0]?.total ?? 0) - removed;
  const hasMore = offset + rows.length < total && rows.length > 0;
  const today = todayISO();
  const readyToArchive = rows.filter((b) => b.auto_close_on && b.status !== "closed");

  async function more() {
    setBusy(true);
    const res = await loadInbox(query, offset + rows.length);
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    setRows((r) => [...r, ...res.rows.filter((x) => !r.some((y) => y.id === x.id))]);
  }

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function doArchive(ids: string[]) {
    if (!ids.length || working) return;
    setWorking(true);
    const res = await archiveBooks(ids);
    setWorking(false);
    if (!res.ok) return toast(res.error, "error");
    toast(`จัดเก็บเข้าแฟ้มแล้ว ${res.count} เรื่อง`, "success");
    // รายการที่ซ่อนเรื่องที่จัดเก็บแล้ว: เอาออกทันที
    if (filter === "active" || filter === "assigned" || filter === "uncategorized") {
      setRows((r) => r.filter((b) => !ids.includes(b.id)));
      setRemoved((n) => n + ids.length);
    } else {
      setRows((r) => r.map((b) => (ids.includes(b.id) ? { ...b, status: "closed", auto_close_on: null, category: b.category ?? "other" } : b)));
    }
    setSelected(new Set());
    router.refresh();
  }

  async function doCategory() {
    const ids = [...selected];
    if (!ids.length || !isCategory(bulkCat) || working) return;
    setWorking(true);
    const res = await setCategory(ids, bulkCat);
    setWorking(false);
    if (!res.ok) return toast(res.error, "error");
    toast(`กำหนดกลุ่มงาน "${CATEGORY_LABEL[bulkCat]}" แล้ว ${res.count} เรื่อง`, "success");
    if (filter === "uncategorized") {
      setRows((r) => r.filter((b) => !ids.includes(b.id)));
      setRemoved((n) => n + ids.length);
    } else {
      setRows((r) => r.map((b) => (ids.includes(b.id) ? { ...b, category: bulkCat } : b)));
    }
    setSelected(new Set());
    setBulkCat("");
    router.refresh();
  }

  async function doReopen(b: InboxRow) {
    if (working || !confirm(`นำหนังสือเลขรับ ${b.receive_no}/${b.year} กลับมาดำเนินการ?\nหนังสือจะออกจากแฟ้มจัดเก็บ และระบบจะไม่จัดเก็บเรื่องนี้อัตโนมัติอีก`)) return;
    setWorking(true);
    const res = await reopenBook(b.id, "");
    setWorking(false);
    if (!res.ok) return toast(res.error, "error");
    toast("นำกลับมาดำเนินการแล้ว", "success");
    setRows((r) => r.filter((x) => x.id !== b.id));
    setRemoved((n) => n + 1);
    router.refresh();
  }

  if (!rows.length) {
    return <EmptyState icon={<Tray size={40} weight="duotone" className="text-sky-400" />} title={q ? "ไม่พบหนังสือที่ค้นหา" : EMPTY_TEXT[filter]} />;
  }

  let lastMonth = "";
  return (
    <>
      {isOffice && filter === "assigned" && readyToArchive.length > 0 && (
        <div className="mb-3 flex flex-col gap-2 rounded-[var(--radius-card)] border-[1.5px] border-green-300 bg-green-50 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm text-green-900">
            <b>ผู้รับอ่านครบแล้ว {readyToArchive.length} เรื่อง</b> · ระบบจะจัดเก็บเข้าแฟ้มเองเมื่อครบ 7 วัน หรือเลยกำหนดส่ง
          </p>
          <Button variant="success" size="sm" disabled={working} onClick={() => doArchive(readyToArchive.map((b) => b.id))}>
            <FolderSimple size={18} weight="bold" /> จัดเก็บตอนนี้
          </Button>
        </div>
      )}
      <Card className="p-0 md:p-0">
        <p className="border-b border-line px-4 py-3 text-sm text-muted">
          {q ? <>ผลการค้นหา &ldquo;{q}&rdquo; </> : null}{total.toLocaleString("th-TH")} ฉบับ
          {filter === "active" && !q && <> ที่รอเสนอ/รอเกษียน (เรื่องที่มอบหมายแล้วอยู่ใน <Link href={hrefFor("assigned", "")} className="font-semibold text-navy-700 underline">การมอบหมายงาน</Link> · จัดเก็บแล้วอยู่ใน <Link href={hrefFor("archive", "")} className="font-semibold text-navy-700 underline">แฟ้มจัดเก็บ</Link>)</>}
          {filter === "assigned" && !q && <> ที่ ผอ. เกษียนมอบหมายแล้ว (ระบบจัดเก็บเข้าแฟ้มเองเมื่อผู้รับอ่านครบ)</>}
          {offset > 0 && <> · <Link href={hrefFor(filter, q)} className="font-semibold text-navy-700 underline">กลับไปรายการแรก</Link></>}
        </p>
        <ul className="divide-y divide-slate-100">
          {rows.map((b) => {
            const urgency = (b.urgency in URGENCY_LABEL ? b.urgency : 0) as Urgency;
            const closed = b.status === "closed";
            const overdue = !!b.due_date && b.due_date < today && !closed;
            const cat = isCategory(b.category) ? b.category : null;
            const allRead = b.recipient_count > 0 && b.read_count === b.recipient_count;
            const heading = isArchive ? monthHeading(b.received_at) : "";
            const showHeading = isArchive && heading !== lastMonth;
            lastMonth = heading;
            const checked = selected.has(b.id);
            return (
              <li key={b.id}>
                {showHeading && <h2 className="bg-slate-50 px-4 py-2 text-sm font-bold text-slate-700">{heading}</h2>}
                <div className={`flex items-stretch ${b.unread ? "bg-sky-50/50" : ""} ${checked ? "bg-navy-50" : ""}`}>
                  {selectable && (
                    <button type="button" onClick={() => toggle(b.id)} aria-pressed={checked}
                      aria-label={`${checked ? "ยกเลิกเลือก" : "เลือก"} เลขรับ ${b.receive_no}/${b.year}`}
                      className="flex w-12 shrink-0 items-center justify-center text-navy-700 hover:bg-sky-50">
                      {checked ? <CheckSquare size={26} weight="fill" /> : <Square size={26} className="text-slate-400" />}
                    </button>
                  )}
                  <Link href={`/saraban/book/${b.id}`} className={`flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 hover:bg-sky-50 ${selectable ? "" : "pl-4"}`}>
                    <span className={`flex min-w-14 shrink-0 flex-col items-center rounded-xl px-2 py-1 ${closed ? "bg-slate-100 text-slate-700" : "bg-red-50 text-red-900"}`}>
                      <span className="font-display text-lg font-bold leading-tight">{b.receive_no}</span>
                      <span className="text-[0.6875rem] leading-tight">/{b.year}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`flex items-center gap-1.5 ${b.unread ? "font-bold" : "font-semibold"}`}>
                        {b.unread && <><span className="size-2 shrink-0 rounded-full bg-sky-600" aria-hidden /><span className="sr-only">ยังไม่อ่าน</span></>}
                        {b.secret && <><LockSimple size={18} weight="fill" className="shrink-0 text-red-700" aria-hidden /><span className="sr-only">หนังสือลับ</span></>}
                        <span className="line-clamp-2">{b.subject}</span>
                      </span>
                      <span className={`block truncate text-sm text-muted ${b.unread ? "font-semibold" : ""}`}>
                        {b.from_org}{b.doc_no ? ` · ${b.doc_no}` : ""}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        {cat ? (
                          <span className={`rounded-full px-2.5 py-0.5 font-bold ${CATEGORY_STYLE[cat].chip}`}>{CATEGORY_LABEL[cat]}</span>
                        ) : !closed ? (
                          <span className="rounded-full border border-amber-400 bg-amber-50 px-2.5 py-0.5 font-bold text-amber-900">ยังไม่กำหนดกลุ่มงาน</span>
                        ) : null}
                        {!isArchive && urgency > 0 && <span className={`rounded-full px-2.5 py-0.5 font-bold ${URGENCY_STYLE[urgency]}`}>{URGENCY_LABEL[urgency]}</span>}
                        {!isArchive && <span className="rounded-full bg-sky-100 px-2.5 py-0.5 font-bold text-sky-900">{STATUS_LABEL[b.status as BookStatus] ?? b.status}</span>}
                        {b.recipient_count > 0 && (
                          <span className={`rounded-full px-2.5 py-0.5 font-bold ${allRead ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-700"}`}>
                            {allRead ? "อ่านครบ" : "อ่าน"} {b.read_count}/{b.recipient_count}
                          </span>
                        )}
                        {b.auto_close_on && !closed && (
                          <span className="rounded-full border border-green-300 px-2.5 py-0.5 font-bold text-green-800">จัดเก็บอัตโนมัติ {formatThaiDate(b.auto_close_on)}</span>
                        )}
                        {b.due_date && !closed && (
                          <span className={`rounded-full px-2.5 py-0.5 font-bold ${overdue ? "bg-red-600 text-white" : "bg-slate-100 text-slate-700"}`}>
                            {overdue ? "เลยกำหนด " : "กำหนด "}{formatThaiDate(b.due_date)}
                          </span>
                        )}
                        <span className="text-muted">
                          รับ {formatThaiDate(todayISO(new Date(b.received_at)))}
                          {closed && b.closed_at ? ` · จัดเก็บ ${formatThaiDate(todayISO(new Date(b.closed_at)))}` : ""}
                          {b.holder_name ? ` · อยู่ที่ ${b.holder_name}` : ""}
                        </span>
                      </span>
                    </span>
                    <CaretRight size={20} className="shrink-0 text-slate-400" />
                  </Link>
                </div>
                {isArchive && isOffice && closed && (
                  <div className="flex justify-end px-4 pb-3">
                    <Button variant="secondary" size="sm" disabled={working} onClick={() => doReopen(b)}>
                      <ArrowCounterClockwise size={16} weight="bold" /> นำกลับมาดำเนินการ
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {hasMore && (
          <div className="border-t border-line p-3">
            <Button variant="secondary" className="w-full" onClick={more} disabled={busy}>
              {busy ? "กำลังโหลด…" : `โหลดเพิ่ม (เหลือ ${(total - offset - rows.length).toLocaleString("th-TH")} ฉบับ)`}
            </Button>
          </div>
        )}
      </Card>

      {selectable && selected.size > 0 && (
        // แถบคำสั่งของรายการที่เลือก: ลอยเหนือแถบเมนูล่าง
        <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 mt-3 flex flex-col gap-2 rounded-[var(--radius-card)] border-[1.5px] border-navy-700 bg-white p-3 shadow-lg md:bottom-4 sm:flex-row sm:flex-wrap sm:items-center"
          role="region" aria-label="คำสั่งสำหรับหนังสือที่เลือก">
          <span className="flex items-center gap-2 text-sm font-bold">
            เลือก {selected.size} เรื่อง
            <button type="button" onClick={() => setSelected(new Set())} className="rounded-lg px-2 py-1 text-navy-700 underline">ยกเลิก</button>
          </span>
          <span className="flex flex-1 gap-2">
            <label htmlFor="bulk-cat" className="sr-only">กลุ่มงาน</label>
            <select id="bulk-cat" className="field-input min-w-0 flex-1" value={bulkCat} onChange={(e) => setBulkCat(e.target.value as Category | "")}>
              <option value="">เลือกกลุ่มงาน…</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
            </select>
            <Button variant="secondary" disabled={working || !bulkCat} onClick={doCategory}>กำหนดกลุ่มงาน</Button>
          </span>
          <Button variant="success" disabled={working} onClick={() => doArchive([...selected])}>
            <FolderSimple size={18} weight="bold" /> จัดเก็บเข้าแฟ้ม
          </Button>
        </div>
      )}
    </>
  );
}
