"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight, Atom, BookOpenText, Books, Calculator, DownloadSimple, Eye, Fire, Globe, Heartbeat, LockKey, MagnifyingGlass, NotePencil, Palette, SealCheck, Smiley, Translate, Wrench,
  type Icon,
} from "@phosphor-icons/react";
import { formatThaiDate } from "@/lib/thai-date";
import { areaColor } from "@/lib/research/area";
import { PublicFooter, PublicHeader } from "./public-shell";

export type ResearchItem = {
  id: string; title: string; learning_area: string | null; grade_label: string | null; research_type: string | null; abstract: string | null;
  tags: string | null; author: string; views: number; downloads: number; published: string; year: number; term: number;
};

const AREA_ICON: Record<string, Icon> = {
  "ภาษาไทย": BookOpenText, "คณิตศาสตร์": Calculator, "วิทยาศาสตร์และเทคโนโลยี": Atom, "สังคมศึกษา ศาสนา และวัฒนธรรม": Globe,
  "สุขศึกษาและพลศึกษา": Heartbeat, "ศิลปะ": Palette, "การงานอาชีพ": Wrench, "ภาษาต่างประเทศ": Translate, "ปฐมวัย": Smiley,
};
const styleOf = (a: string | null) => ({ icon: AREA_ICON[a ?? ""] ?? Books, color: areaColor(a) });
const NEW_DAYS = 14;
const SORTS = { new: "ล่าสุด", popular: "ยอดชมมากสุด", download: "ขอไฟล์มากสุด", name: "ชื่อ ก–ฮ" } as const;
const PAGE = 10;

export function ResearchView({ items, signedIn, failed }: { items: ResearchItem[]; signedIn: boolean; failed: boolean }) {
  const [q, setQ] = useState("");
  const [area, setArea] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("new");
  const [page, setPage] = useState(1);
  const [missing, setMissing] = useState(false);
  const [now, setNow] = useState(0); // เวลาเครื่องผู้ใช้ — ตั้งหลังโหลดเพื่อไม่ให้ HTML จากเซิร์ฟเวอร์ต่างกับเบราว์เซอร์
  useEffect(() => { setMissing(new URLSearchParams(location.search).has("missing")); setNow(Date.now()); }, []);

  const areas = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of items) if (r.learning_area) m.set(r.learning_area, (m.get(r.learning_area) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [items]);
  const types = useMemo(() => [...new Set(items.map((r) => r.research_type).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "th")), [items]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const r = items.filter((m) => (!area || m.learning_area === area) && (!type || m.research_type === type)
      && (!s || `${m.title} ${m.author} ${m.tags ?? ""} ${m.grade_label ?? ""} ${m.learning_area ?? ""}`.toLowerCase().includes(s)));
    if (sort === "popular") r.sort((a, b) => b.views - a.views);
    else if (sort === "download") r.sort((a, b) => b.downloads - a.downloads);
    else if (sort === "name") r.sort((a, b) => a.title.localeCompare(b.title, "th"));
    return r;
  }, [items, q, area, type, sort]);
  useEffect(() => setPage(1), [q, area, type, sort]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const cur = Math.min(page, pages);
  const shown = list.slice((cur - 1) * PAGE, cur * PAGE);
  const popular = useMemo(() => [...items].sort((a, b) => b.views - a.views).slice(0, 5), [items]);
  const authors = useMemo(() => new Set(items.map((r) => r.author)).size, [items]);

  return (
    <div className="min-h-dvh bg-[#F3F8F7]">
      <PublicHeader title="คลังวิจัยในชั้นเรียนออนไลน์" home="/research" signedIn={signedIn} submitHref="/work/new?kind=research" submitLabel="ส่งงานวิจัย" />
      <main className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-5">
        <section className="relative isolate overflow-hidden rounded-[1.5rem] bg-gradient-to-br from-[#134E4A] via-[#0F766E] to-[#1E3A8A] px-5 py-6 text-white md:px-8 md:py-8">
          <svg aria-hidden viewBox="0 0 400 300" className="pointer-events-none absolute -right-10 -top-16 -z-10 hidden h-[140%] opacity-[0.14] md:block">
            <circle cx="300" cy="90" r="120" fill="none" stroke="#fff" strokeWidth="2" /><circle cx="300" cy="90" r="75" fill="none" stroke="#fff" strokeWidth="2" /><circle cx="300" cy="90" r="30" fill="#fff" opacity=".5" />
          </svg>
          <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold"><LockKey size={16} weight="fill" /> ไฟล์ฉบับเต็มต้องขออนุญาตก่อนดาวน์โหลด</p>
          <h1 className="text-2xl font-bold leading-tight md:text-[2rem]">คลังวิจัยในชั้นเรียน</h1>
          <p className="mt-2 max-w-xl text-white/90">งานวิจัยที่ครูใช้พัฒนาผู้เรียน<span className="hidden sm:inline"> ผ่านการพิจารณาจากผู้อำนวยการแล้ว</span> อ่านบทคัดย่อได้ทันที ต้องการไฟล์ฉบับเต็มกรอกแบบขอดาวน์โหลด</p>
          <dl className="mt-5 grid max-w-xl grid-cols-3 gap-2">
            <Num label="งานวิจัย" value={items.length} />
            <Num label="ครูผู้วิจัย" value={authors} />
            <Num label="ขอไฟล์แล้ว" value={items.reduce((a, r) => a + r.downloads, 0)} />
          </dl>
        </section>

        <ol aria-label="ขั้นตอนขอไฟล์ฉบับเต็ม" className="grid grid-cols-3 gap-1 rounded-[1.25rem] bg-white p-3 shadow-[0_2px_12px_rgba(15,118,110,0.07)] sm:gap-3">
          {STEPS.map(([I, t, d], i) => (
            <li key={t} className="flex flex-col items-center gap-1.5 rounded-xl px-1 py-1 text-center sm:flex-row sm:gap-3 sm:px-2 sm:py-1.5 sm:text-left">
              <span aria-hidden className="relative flex size-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-[#0F766E]">
                <I size={24} weight="duotone" />
                <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-[#0F766E] text-[0.6875rem] font-bold text-white">{i + 1}</span>
              </span>
              <span className="min-w-0"><span className="block text-sm font-semibold leading-snug sm:text-base">{t}</span><span className="hidden text-sm text-muted sm:block">{d}</span></span>
            </li>
          ))}
        </ol>

        {missing && <p role="status" className="rounded-xl bg-amber-50 p-3 font-medium text-amber-900">ไม่พบงานวิจัยที่ต้องการ (อาจถูกนำออกจากคลังแล้ว) เลือกงานอื่นจากรายการด้านล่างได้</p>}
        {failed && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">โหลดคลังวิจัยไม่สำเร็จ กรุณารีเฟรชหน้านี้อีกครั้ง</p>}

        {areas.length > 1 && (
          <div role="group" aria-label="กรองตามกลุ่มสาระ" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
            <Chip active={!area} onClick={() => setArea("")} label="ทั้งหมด" count={items.length} color="#134E4A" icon={Books} />
            {areas.map(([a, n]) => <Chip key={a} active={area === a} onClick={() => setArea(area === a ? "" : a)} label={a} count={n} color={styleOf(a).color} icon={styleOf(a).icon} />)}
          </div>
        )}

        <div className={`grid gap-4 ${popular.length > 1 ? "lg:grid-cols-[minmax(0,1fr)_18rem]" : ""}`}>
          <section className="flex min-w-0 flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 rounded-[1.25rem] bg-white p-3 shadow-[0_2px_12px_rgba(15,118,110,0.07)] md:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]">
              <label className="relative col-span-2 md:col-span-1">
                <span className="sr-only">ค้นหางานวิจัย</span>
                <MagnifyingGlass size={20} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่องานวิจัย / ผู้วิจัย / คำค้น" className="field-input w-full pl-10" />
              </label>
              <select value={type} onChange={(e) => setType(e.target.value)} className="field-input" aria-label="ประเภทงานวิจัย">
                <option value="">ทุกประเภท</option>{types.map((t) => <option key={t}>{t}</option>)}
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)} className="field-input" aria-label="เรียงตาม">
                {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>เรียง: {v}</option>)}
              </select>
            </div>
            <p className="text-sm text-muted" aria-live="polite">
              {area && <span className="font-semibold text-slate-800">{area} · </span>}พบ {list.length} เรื่อง
              {area || type || q ? <> · <button type="button" className="font-semibold text-navy-700 underline" onClick={() => { setQ(""); setArea(""); setType(""); }}>ล้างตัวกรอง</button></> : null}
            </p>
            {!list.length ? (
              <div className="rounded-[1.25rem] border-2 border-dashed border-teal-200 bg-white p-8 text-center">
                <p className="font-semibold">{items.length ? "ไม่พบงานวิจัยตามเงื่อนไข" : "ยังไม่มีงานวิจัยในคลัง"}</p>
                <p className="text-muted">{items.length ? "ลองคำค้นอื่น หรือล้างตัวกรอง" : "เมื่อครูส่งงานวิจัยและผู้อำนวยการอนุมัติแล้ว งานวิจัยจะแสดงที่นี่"}</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-3">{shown.map((r) => <Row key={r.id} r={r} fresh={now > 0 && now - new Date(r.published).getTime() < NEW_DAYS * 86400000} />)}</ul>
            )}
            {pages > 1 && (
              <nav aria-label="เลือกหน้า" className="flex flex-wrap items-center justify-center gap-1.5">
                <button type="button" disabled={cur <= 1} onClick={() => setPage(cur - 1)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 font-semibold disabled:opacity-40">ก่อนหน้า</button>
                {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                  <button key={n} type="button" onClick={() => setPage(n)} aria-current={n === cur ? "page" : undefined}
                    className={`size-11 rounded-xl font-semibold ${n === cur ? "bg-[#0F766E] text-white" : "border border-slate-300 bg-white"}`}>{n}</button>
                ))}
                <button type="button" disabled={cur >= pages} onClick={() => setPage(cur + 1)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 font-semibold disabled:opacity-40">ถัดไป</button>
              </nav>
            )}
          </section>

          {popular.length > 1 && (
            <aside className="hidden lg:block">
              <section className="sticky top-20 rounded-[1.25rem] bg-white p-4 shadow-[0_2px_12px_rgba(15,118,110,0.07)]">
                <h2 className="mb-2 flex items-center gap-1.5 font-semibold"><Fire size={20} weight="fill" className="text-orange-600" /> งานวิจัยยอดนิยม</h2>
                <ol className="flex flex-col">
                  {popular.map((r, i) => (
                    <li key={r.id} className="border-b border-slate-100 last:border-0">
                      <Link href={`/research/${r.id}`} className="flex min-h-11 items-start gap-2 py-2 hover:text-[#0F766E]">
                        <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-bold text-teal-800">{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-sm font-semibold leading-snug">{r.title}</span>
                          <span className="block truncate text-xs text-muted">{r.author} · ชม {r.views.toLocaleString("th-TH")}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            </aside>
          )}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

function Row({ r, fresh }: { r: ResearchItem; fresh: boolean }) {
  const st = styleOf(r.learning_area);
  const I = st.icon;
  const tags = (r.tags ?? "").split(/[,،]/).map((t) => t.trim()).filter(Boolean).slice(0, 4);
  return (
    <li className="group relative flex gap-3 overflow-hidden rounded-[1.25rem] bg-white p-4 pl-5 shadow-[0_2px_12px_rgba(15,118,110,0.07)] ring-1 ring-slate-900/5 transition-shadow hover:shadow-[0_6px_20px_rgba(15,118,110,0.14)] focus-within:ring-2 focus-within:ring-[#0F766E]">
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: st.color }} />
      <span aria-hidden className="hidden size-12 shrink-0 items-center justify-center rounded-2xl sm:flex" style={{ background: `${st.color}14`, color: st.color }}><I size={26} weight="duotone" /></span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {r.research_type && <span className={`rounded-full px-2 py-0.5 font-bold ${r.research_type.includes("5") ? "bg-amber-100 text-amber-900" : "bg-teal-100 text-teal-900"}`}>{r.research_type}</span>}
          {fresh && <span className="rounded-full bg-rose-600 px-2 py-0.5 font-bold text-white">ใหม่</span>}
          <span className="font-medium" style={{ color: st.color }}>{[r.learning_area, r.grade_label].filter(Boolean).join(" · ")}</span>
        </div>
        <h3 className="font-semibold leading-snug">
          <Link href={`/research/${r.id}`} className="outline-none after:absolute after:inset-0 group-hover:text-[#0F766E]">{r.title}</Link>
        </h3>
        <p className="text-sm text-slate-700">{r.author}</p>
        {r.abstract && <p className="line-clamp-2 text-sm text-slate-600">{r.abstract}</p>}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span>{formatThaiDate(r.published)}</span>
          <span className="inline-flex items-center gap-1"><Eye size={14} /><span className="sr-only">เข้าชม</span> {r.views.toLocaleString("th-TH")}</span>
          <span className="inline-flex items-center gap-1"><DownloadSimple size={14} /><span className="sr-only">ขอไฟล์</span> {r.downloads.toLocaleString("th-TH")}</span>
          {tags.map((t) => <span key={t} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-700">#{t}</span>)}
        </div>
      </div>
      <ArrowRight aria-hidden size={22} className="hidden shrink-0 self-center text-slate-400 transition-transform group-hover:translate-x-1 group-hover:text-[#0F766E] md:block" />
    </li>
  );
}

const STEPS: [Icon, string, string][] = [
  [MagnifyingGlass, "อ่านบทคัดย่อ", "เปิดได้ทันที ไม่ต้องเข้าสู่ระบบ"],
  [NotePencil, "กรอกแบบขอไฟล์", "ชื่อ หน่วยงาน และวัตถุประสงค์"],
  [SealCheck, "ผอ. อนุมัติ แล้วดาวน์โหลด", "ภายใน 7 วัน ผ่านลิงก์ติดตามคำขอ"],
];

function Num({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse rounded-xl bg-white/12 px-3 py-2 ring-1 ring-white/10">
      <dt className="truncate text-sm text-white/85">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value.toLocaleString("th-TH")}</dd>
    </div>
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
