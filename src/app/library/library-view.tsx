"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";
import {
  ArrowSquareOut, Atom, BookOpenText, Books, SealCheck, Calculator, Eye, FilePdf, GameController, Globe, GridFour, Heartbeat, ListBullets,
  MagnifyingGlass, MusicNotes, Palette, Plus, QrCode, SignIn, Smiley, Translate, Wrench, X, YoutubeLogo, type Icon,
} from "@phosphor-icons/react";
import { withBase } from "@/lib/base-path";
import { mediaThumb } from "@/lib/work";
import { formatThaiDate } from "@/lib/thai-date";

export type MediaItem = {
  id: string; title: string; learning_area: string | null; grade_label: string | null; media_type: string | null; url: string | null;
  has_file: boolean; file_name: string | null; creator: string; views: number; published: string;
};

const AREA_STYLE: Record<string, { icon: Icon; from: string; to: string }> = {
  "ภาษาไทย": { icon: BookOpenText, from: "#0F766E", to: "#115E59" },
  "คณิตศาสตร์": { icon: Calculator, from: "#C2410C", to: "#9A3412" },
  "วิทยาศาสตร์และเทคโนโลยี": { icon: Atom, from: "#1D4ED8", to: "#1E3A8A" },
  "สังคมศึกษา ศาสนา และวัฒนธรรม": { icon: Globe, from: "#6D28D9", to: "#4C1D95" },
  "สุขศึกษาและพลศึกษา": { icon: Heartbeat, from: "#BE123C", to: "#881337" },
  "ศิลปะ": { icon: Palette, from: "#A21CAF", to: "#701A75" },
  "การงานอาชีพ": { icon: Wrench, from: "#4D7C0F", to: "#365314" },
  "ภาษาต่างประเทศ": { icon: Translate, from: "#0369A1", to: "#0C4A6E" },
  "ปฐมวัย": { icon: Smiley, from: "#DB2777", to: "#9D174D" },
};
const DEFAULT_STYLE = { icon: MusicNotes, from: "#334155", to: "#1E293B" };
const styleOf = (area: string | null) => AREA_STYLE[area ?? ""] ?? DEFAULT_STYLE;

function typeIcon(m: MediaItem): Icon {
  const t = (m.media_type ?? "").toLowerCase();
  if (t.includes("youtube") || t.includes("วิดีโอ")) return YoutubeLogo;
  if (t.includes("pdf") || t.includes("ใบงาน")) return FilePdf;
  if (t.includes("เกม")) return GameController;
  return ArrowSquareOut;
}

const SORTS = { new: "ล่าสุด", popular: "ยอดชมมากสุด", name: "ชื่อ ก–ฮ" } as const;
const PAGE = 12;
const openHref = (id: string) => withBase(`/library/${id}`);

export function LibraryView({ items, signedIn, failed }: { items: MediaItem[]; signedIn: boolean; failed: boolean }) {
  const [q, setQ] = useState("");
  const [area, setArea] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("new");
  const [view, setView] = useState<"cards" | "table">("cards");
  const [page, setPage] = useState(1);
  const [qr, setQr] = useState<MediaItem | null>(null);
  const [views, setViews] = useState<Record<string, number>>({});
  const [missing, setMissing] = useState(false);
  const [wide, setWide] = useState(true);

  useEffect(() => {
    setMissing(new URLSearchParams(location.search).has("missing"));
    try { const v = localStorage.getItem("tsr-library-view"); if (v === "table" || v === "cards") setView(v); } catch { /* ไม่มีที่เก็บก็ใช้ค่าเริ่มต้น */ }
    const mq = matchMedia("(min-width: 768px)");
    const sync = () => setWide(mq.matches);
    sync(); mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const shownView = wide ? view : "cards"; // จอมือถือแสดงแบบการ์ดเสมอ ตารางกว้างเกินจอ
  const changeView = (v: "cards" | "table") => { setView(v); try { localStorage.setItem("tsr-library-view", v); } catch { /* ข้าม */ } };

  const areas = useMemo(() => [...new Set(items.map((m) => m.learning_area).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "th")), [items]);
  const types = useMemo(() => [...new Set(items.map((m) => m.media_type).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "th")), [items]);
  const viewsOf = (m: MediaItem) => views[m.id] ?? m.views;

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const r = items.filter((m) => (!area || m.learning_area === area) && (!type || m.media_type === type)
      && (!s || `${m.title} ${m.creator} ${m.learning_area ?? ""} ${m.grade_label ?? ""}`.toLowerCase().includes(s)));
    if (sort === "popular") r.sort((a, b) => (views[b.id] ?? b.views) - (views[a.id] ?? a.views));
    else if (sort === "name") r.sort((a, b) => a.title.localeCompare(b.title, "th"));
    return r;
  }, [items, q, area, type, sort, views]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const cur = Math.min(page, pages);
  const shown = list.slice((cur - 1) * PAGE, cur * PAGE);
  useEffect(() => setPage(1), [q, area, type, sort]);

  const totalViews = items.reduce((a, m) => a + viewsOf(m), 0);
  const byArea = areas.map((a) => [a, items.filter((m) => m.learning_area === a).length] as const).sort((a, b) => b[1] - a[1]);
  const opened = (m: MediaItem) => setViews((v) => ({ ...v, [m.id]: (v[m.id] ?? m.views) + 1 }));

  return (
    <div className="min-h-dvh bg-[#F5F8FF]">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Image src={withBase("/icons/logo.png")} alt="" width={44} height={44} className="size-11 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-navy-800">คลังสื่อการเรียนรู้ออนไลน์</p>
            <p className="truncate text-sm text-muted">โรงเรียนอนุบาลเทพสุนทรินทร์ · สพป.แพร่ เขต 1</p>
          </div>
          {signedIn ? (
            <Link href="/work/new?kind=teaching_media" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-navy-700 px-3.5 font-semibold text-white hover:bg-navy-800">
              <Plus size={20} weight="bold" /> <span className="hidden sm:inline">ส่งสื่อ</span><span className="sr-only sm:hidden">ส่งสื่อ</span>
            </Link>
          ) : (
            <Link href="/login" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-[1.5px] border-navy-700 px-3.5 font-semibold text-navy-700 hover:bg-navy-50">
              <SignIn size={20} /> <span className="hidden sm:inline">ครูเข้าสู่ระบบ</span><span className="sr-only sm:hidden">ครูเข้าสู่ระบบ</span>
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-5">
        <section className="relative isolate overflow-hidden rounded-[1.5rem] bg-gradient-to-br from-navy-800 via-navy-700 to-[#4338CA] px-5 py-6 text-white md:px-8 md:py-8">
          <HeroArt />
          <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold"><SealCheck size={16} weight="fill" /> สื่อที่ผู้อำนวยการอนุมัติแล้ว</p>
          <h1 className="text-2xl font-bold leading-tight md:text-[2rem]">คลังสื่อการเรียนรู้ของโรงเรียน</h1>
          <p className="mt-2 max-w-xl text-white/90">เกม ใบงาน วิดีโอ และสื่อดิจิทัลที่ครูจัดทำ<span className="hidden sm:inline"> ตั้งแต่ปฐมวัยถึงประถมศึกษา</span> เปิดใช้ได้ทันทีหรือสแกน QR Code บนมือถือ</p>
          <dl className="mt-5 grid max-w-3xl grid-cols-2 gap-2 sm:grid-cols-4">
            <Num label="สื่อทั้งหมด" value={items.length} />
            <Num label="กลุ่มสาระ" value={areas.length} />
            <Num label="ยอดเปิดชมรวม" value={totalViews} />
            <Num label="ครูผู้จัดทำ" value={new Set(items.map((m) => m.creator)).size} />
          </dl>
        </section>

        {missing && <p role="status" className="rounded-xl bg-amber-50 p-3 font-medium text-amber-900">ไม่พบสื่อที่ต้องการ (อาจถูกนำออกจากคลังแล้ว) เลือกสื่ออื่นจากรายการด้านล่างได้</p>}
        {failed && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">โหลดคลังสื่อไม่สำเร็จ กรุณารีเฟรชหน้านี้อีกครั้ง</p>}

        {byArea.length > 1 && (
          <div role="group" aria-label="กรองตามกลุ่มสาระ" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
            <Chip active={!area} onClick={() => setArea("")} label="ทั้งหมด" count={items.length} color="#1E3A8A" icon={Books} />
            {byArea.map(([a, n]) => {
              const st = styleOf(a);
              return <Chip key={a} active={area === a} onClick={() => setArea(area === a ? "" : a)} label={a} count={n} color={st.from} icon={st.icon} />;
            })}
          </div>
        )}

        <section className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 rounded-[1.25rem] bg-white p-3 shadow-[0_2px_12px_rgba(30,58,138,0.07)] md:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))_auto]">
            <label className="relative col-span-2 md:col-span-1">
              <span className="sr-only">ค้นหาสื่อ</span>
              <MagnifyingGlass size={20} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อสื่อ / ครู / ชั้น" className="field-input w-full pl-10" />
            </label>
            <select value={type} onChange={(e) => setType(e.target.value)} className="field-input" aria-label="ประเภทสื่อ">
              <option value="">ทุกประเภท</option>{types.map((t) => <option key={t}>{t}</option>)}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)} className="field-input" aria-label="เรียงตาม">
              {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>เรียง: {v}</option>)}
            </select>
            <div className="hidden gap-1 rounded-xl bg-slate-200/70 p-1 md:flex" role="group" aria-label="รูปแบบการแสดง">
              <button type="button" onClick={() => changeView("cards")} aria-pressed={view === "cards"} className={`flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg px-3 text-sm font-semibold ${view === "cards" ? "bg-white text-navy-800 shadow-sm" : "text-slate-600"}`}><GridFour size={18} /> การ์ด</button>
              <button type="button" onClick={() => changeView("table")} aria-pressed={view === "table"} className={`flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg px-3 text-sm font-semibold ${view === "table" ? "bg-white text-navy-800 shadow-sm" : "text-slate-600"}`}><ListBullets size={18} /> ตาราง</button>
            </div>
          </div>
          <p className="text-sm text-muted" aria-live="polite">
            {area && <span className="font-semibold text-slate-800">{area} · </span>}พบ {list.length} รายการ{area || type || q ? <> · <button type="button" className="font-semibold text-navy-700 underline" onClick={() => { setQ(""); setArea(""); setType(""); }}>ล้างตัวกรอง</button></> : null}
          </p>

          {!list.length ? (
            <div className="rounded-[1.25rem] border-2 border-dashed border-sky-200 bg-white p-8 text-center">
              <p className="font-semibold">{items.length ? "ไม่พบสื่อตามเงื่อนไข" : "ยังไม่มีสื่อในคลัง"}</p>
              <p className="text-muted">{items.length ? "ลองคำค้นอื่น หรือล้างตัวกรอง" : "เมื่อครูส่งสื่อและผู้อำนวยการอนุมัติแล้ว สื่อจะแสดงที่นี่"}</p>
            </div>
          ) : shownView === "cards" ? (
            <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
              {shown.map((m) => <Card key={m.id} m={m} views={viewsOf(m)} onOpen={() => opened(m)} onQr={() => setQr(m)} />)}
            </ul>
          ) : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="ตารางสื่อ (เลื่อนซ้าย-ขวาได้)">
              <table className="data-table">
                <thead><tr><th>#</th><th>ชื่อสื่อ</th><th>กลุ่มสาระ</th><th>ประเภท</th><th>ผู้จัดทำ</th><th className="text-right">ยอดชม</th><th><span className="sr-only">QR Code</span></th></tr></thead>
                <tbody>
                  {shown.map((m, i) => (
                    <tr key={m.id}>
                      <td>{(cur - 1) * PAGE + i + 1}</td>
                      <td><a href={openHref(m.id)} target="_blank" rel="noopener" onClick={() => opened(m)} className="font-semibold text-navy-700 hover:underline">{m.title}</a></td>
                      <td>{m.learning_area ?? "-"}</td>
                      <td>{m.media_type ?? "-"}</td>
                      <td className="whitespace-nowrap">{m.creator}</td>
                      <td className="text-right font-bold">{viewsOf(m)}</td>
                      <td><button type="button" onClick={() => setQr(m)} aria-label={`QR Code ของ ${m.title}`} className="flex size-10 items-center justify-center rounded-lg text-navy-700 hover:bg-sky-50"><QrCode size={22} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pages > 1 && (
            <nav aria-label="เลือกหน้า" className="flex flex-wrap items-center justify-center gap-1.5">
              <button type="button" disabled={cur <= 1} onClick={() => setPage(cur - 1)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 font-semibold disabled:opacity-40">ก่อนหน้า</button>
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === cur ? "page" : undefined}
                  className={`size-11 rounded-xl font-semibold ${n === cur ? "bg-navy-700 text-white" : "border border-slate-300 bg-white"}`}>{n}</button>
              ))}
              <button type="button" disabled={cur >= pages} onClick={() => setPage(cur + 1)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 font-semibold disabled:opacity-40">ถัดไป</button>
            </nav>
          )}
        </section>
      </main>
      <footer className="py-6 text-center text-sm text-muted">โรงเรียนอนุบาลเทพสุนทรินทร์ · ระบบสารสนเทศนักเรียน TSR-SIS</footer>
      {qr && <QrDialog m={qr} onClose={() => setQr(null)} />}
    </div>
  );
}

function Num({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse rounded-xl bg-white/12 px-3 py-2 ring-1 ring-white/10">
      <dt className="text-sm text-white/85">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value.toLocaleString("th-TH")}</dd>
    </div>
  );
}

const NEW_DAYS = 14;
const isNew = (iso: string) => Date.now() - new Date(iso).getTime() < NEW_DAYS * 86400000;

function Card({ m, views, onOpen, onQr }: { m: MediaItem; views: number; onOpen: () => void; onQr: () => void }) {
  const st = styleOf(m.learning_area);
  const thumb = mediaThumb(m.url);
  const [broken, setBroken] = useState(false);
  const img = useRef<HTMLImageElement | null>(null);
  // ภาพที่โหลดไม่ขึ้นก่อน React พร้อม (onError ไม่ทำงาน) ให้ตรวจซ้ำหลังโหลดหน้า
  useEffect(() => { const el = img.current; if (el?.complete && el.naturalWidth < 2) setBroken(true); }, []);
  const AreaIcon = st.icon;
  const TypeIcon = typeIcon(m);
  const fresh = isNew(m.published);
  return (
    <li className="group flex overflow-hidden rounded-[1.25rem] bg-white shadow-[0_2px_12px_rgba(30,58,138,0.08)] ring-1 ring-slate-900/5 transition-shadow hover:shadow-[0_8px_24px_rgba(30,58,138,0.14)] sm:flex-col">
      <a href={openHref(m.id)} target="_blank" rel="noopener" onClick={onOpen} tabIndex={-1} aria-hidden
        className="relative block w-28 shrink-0 overflow-hidden sm:aspect-[16/10] sm:w-auto">
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white" style={{ background: `radial-gradient(120% 90% at 85% 10%, rgba(255,255,255,0.22), transparent 55%), linear-gradient(135deg, ${st.from}, ${st.to})` }}>
          <AreaIcon size={44} weight="duotone" className="drop-shadow-sm" />
          <span className="hidden px-3 text-center text-sm font-semibold sm:block">{m.learning_area ?? "สื่อการเรียนรู้"}</span>
        </span>
        {thumb && !broken && (
          // eslint-disable-next-line @next/next/no-img-element -- ภาพจาก YouTube/Google Drive (โดเมนภายนอก) วางทับกราฟิกกลุ่มสาระ
          <img ref={img} src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)}
            onLoad={(e) => { if (e.currentTarget.naturalWidth < 2) setBroken(true); }}
            className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-105" />
        )}
        {m.media_type && <span className="absolute left-2 top-2 hidden items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-xs font-semibold text-white sm:inline-flex"><TypeIcon size={14} weight="bold" />{m.media_type}</span>}
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-xs font-bold text-slate-800"><Eye size={14} weight="bold" />{views.toLocaleString("th-TH")}</span>
      </a>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
        <div className="flex items-start gap-1.5">
          <h3 className="line-clamp-2 flex-1 font-semibold leading-snug">{m.title}</h3>
          {fresh && <span className="mt-0.5 shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">ใหม่</span>}
        </div>
        <p className="truncate text-sm text-muted">{m.creator}</p>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
          <span className="size-2 shrink-0 rounded-full" style={{ background: st.from }} aria-hidden />
          <span className="truncate">{[m.learning_area, m.grade_label, formatThaiDate(m.published)].filter(Boolean).join(" · ")}</span>
        </p>
        {m.media_type && <p className="flex items-center gap-1 text-xs font-semibold text-slate-700 sm:hidden"><TypeIcon size={14} weight="bold" />{m.media_type}</p>}
        <div className="mt-auto flex gap-2 pt-2">
          <a href={openHref(m.id)} target="_blank" rel="noopener" onClick={onOpen} className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-navy-700 font-semibold text-white hover:bg-navy-800">
            <ArrowSquareOut size={18} weight="bold" /> เปิดสื่อ<span className="sr-only"> {m.title}</span>
          </a>
          <button type="button" onClick={onQr} aria-label={`QR Code ของ ${m.title}`} className="flex size-11 items-center justify-center rounded-xl border-[1.5px] border-slate-300 text-navy-700 hover:bg-sky-50"><QrCode size={22} /></button>
        </div>
      </div>
    </li>
  );
}

function Chip({ active, onClick, label, count, color, icon: I }: { active: boolean; onClick: () => void; label: string; count: number; color: string; icon: Icon }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border-[1.5px] py-1 pl-1.5 pr-3 text-sm font-semibold transition-colors ${active ? "text-white" : "border-slate-200 bg-white text-slate-800 hover:border-slate-300"}`}
      style={active ? { background: color, borderColor: color } : undefined}>
      <span className="flex size-8 items-center justify-center rounded-full" style={{ background: active ? "rgba(255,255,255,0.2)" : `${color}1A`, color: active ? "#fff" : color }}><I size={18} weight="duotone" /></span>
      <span className="whitespace-nowrap">{label}</span>
      <span className={`rounded-full px-1.5 text-xs tabular-nums ${active ? "bg-white/25" : "bg-slate-100 text-slate-600"}`}>{count}</span>
    </button>
  );
}

function HeroArt() {
  return (
    <svg aria-hidden viewBox="0 0 400 300" className="pointer-events-none absolute -right-10 -top-16 -z-10 hidden h-[140%] opacity-[0.14] md:block">
      <circle cx="300" cy="90" r="120" fill="none" stroke="#fff" strokeWidth="2" />
      <circle cx="300" cy="90" r="75" fill="none" stroke="#fff" strokeWidth="2" />
      <circle cx="300" cy="90" r="30" fill="#fff" opacity=".5" />
    </svg>
  );
}

function QrDialog({ m, onClose }: { m: MediaItem; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const link = typeof window === "undefined" ? "" : `${location.origin}${openHref(m.id)}`;
  useEffect(() => {
    ref.current?.showModal();
    QRCode.toDataURL(link, { width: 600, margin: 2, errorCorrectionLevel: "M" }).then(setSrc).catch(() => setSrc(null));
  }, [link]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="qr-title" className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-[1.5rem] p-0 backdrop:bg-slate-900/60">
      <div className="flex flex-col items-center gap-3 p-5 text-center">
        <div className="flex w-full items-start gap-2">
          <h2 id="qr-title" className="flex-1 text-left text-lg font-semibold leading-snug">{m.title}</h2>
          <button type="button" onClick={() => ref.current?.close()} aria-label="ปิด" className="flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100"><X size={20} /></button>
        </div>
        {src ? <Image src={src} alt={`QR Code เปิดสื่อ ${m.title}`} width={280} height={280} unoptimized className="size-64 rounded-xl border border-slate-200" /> : <div className="size-64 animate-pulse rounded-xl bg-slate-100" />}
        <p className="text-sm text-muted">สแกนด้วยกล้องมือถือเพื่อเปิดสื่อ · {m.creator}</p>
        <div className="flex w-full gap-2">
          {src && <a href={src} download={`QR-${m.title.slice(0, 40)}.png`} className="flex min-h-11 flex-1 items-center justify-center rounded-xl border-[1.5px] border-slate-300 font-semibold hover:bg-slate-50">บันทึกรูป QR</a>}
          <a href={openHref(m.id)} target="_blank" rel="noopener" className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-navy-700 font-semibold text-white"><ArrowSquareOut size={18} /> เปิดสื่อ</a>
        </div>
      </div>
    </dialog>
  );
}
