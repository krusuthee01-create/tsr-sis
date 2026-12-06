import Link from "next/link";
import { redirect } from "next/navigation";
import { CaretRight, DownloadSimple, Eye, LockKey } from "@phosphor-icons/react/dist/ssr";
import { supabaseServer } from "@/lib/supabase/server";
import { formatThaiDate } from "@/lib/thai-date";
import { PublicFooter, PublicHeader } from "../public-shell";
import type { ResearchItem } from "../research-view";
import { areaColor } from "@/lib/research/area";
import { CiteBox } from "./cite-box";
import { RequestForm } from "./request-form";

export const dynamic = "force-dynamic";

async function load(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const sb = await supabaseServer();
  const [{ data }, { data: auth }] = await Promise.all([sb.rpc("research_library"), sb.auth.getUser()]);
  const all = (data ?? []) as ResearchItem[];
  const item = all.find((r) => r.id === id) ?? null;
  return item ? { item, all, sb, signedIn: Boolean(auth.user) } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(id);
  return { title: r ? r.item.title.slice(0, 80) : "คลังวิจัยในชั้นเรียน" };
}

/** รายละเอียดงานวิจัย (สาธารณะ): ข้อมูลงาน + บทคัดย่อ + แบบขอดาวน์โหลดไฟล์ฉบับเต็ม */
export default async function ResearchDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(id);
  if (!r) redirect("/research?missing=1");
  const { item, all, sb, signedIn } = r;
  const { data: views } = await sb.rpc("research_hit", { p_id: id });
  const tags = (item.tags ?? "").split(/[,،]/).map((t) => t.trim()).filter(Boolean);
  const st = { color: areaColor(item.learning_area) };
  const related = all.filter((x) => x.id !== item.id && x.learning_area && x.learning_area === item.learning_area).slice(0, 4);
  const cite = `${plainName(item.author)}. (${item.year}). ${item.title}${item.research_type ? ` [${item.research_type}]` : ""}. โรงเรียนอนุบาลเทพสุนทรินทร์ สำนักงานเขตพื้นที่การศึกษาประถมศึกษาแพร่ เขต 1.`;
  return (
    <div className="min-h-dvh bg-[#F3F8F7]">
      <PublicHeader title="คลังวิจัยในชั้นเรียนออนไลน์" home="/research" signedIn={signedIn} submitHref="/work/new?kind=research" submitLabel="ส่งงานวิจัย" />
      <main className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-5">
        <nav aria-label="ตำแหน่งหน้า" className="flex min-w-0 items-center gap-1 text-sm">
          <Link href="/research" className="inline-flex min-h-11 shrink-0 items-center font-semibold text-navy-700 hover:underline">คลังวิจัย</Link>
          <CaretRight size={14} className="shrink-0 text-slate-400" />
          <span className="truncate text-muted">{item.learning_area ?? "งานวิจัย"}</span>
        </nav>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          <div className="flex min-w-0 flex-col gap-4">
            <article className="relative flex flex-col gap-4 overflow-hidden rounded-[1.5rem] bg-white p-5 shadow-[0_2px_12px_rgba(15,118,110,0.08)] md:p-7">
              <span aria-hidden className="absolute inset-x-0 top-0 h-1.5" style={{ background: st.color }} />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {item.research_type && <span className={`rounded-full px-2.5 py-0.5 font-bold ${item.research_type.includes("5") ? "bg-amber-100 text-amber-900" : "bg-teal-100 text-teal-900"}`}>{item.research_type}</span>}
                {item.learning_area && <span className="font-semibold" style={{ color: st.color }}>{[item.learning_area, item.grade_label].filter(Boolean).join(" · ")}</span>}
              </div>
              <h1 className="text-xl font-bold leading-snug text-[#134E4A] md:text-[1.75rem] md:leading-tight">{item.title}</h1>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                <span className="text-base font-semibold text-slate-800">{item.author}</span>
                <span>ภาคเรียนที่ {item.term}/{item.year} · เผยแพร่ {formatThaiDate(item.published)}</span>
                <span className="inline-flex items-center gap-1"><Eye size={16} /> เข้าชม {Number(views ?? item.views).toLocaleString("th-TH")}</span>
                <span className="inline-flex items-center gap-1"><DownloadSimple size={16} /> ขอไฟล์ {item.downloads.toLocaleString("th-TH")}</span>
              </p>
              <section className="border-t border-slate-100 pt-4">
                <h2 className="mb-2 text-lg font-semibold">บทคัดย่อ</h2>
                {item.abstract ? <p className="whitespace-pre-line text-[1.0625rem] leading-[1.9] text-slate-800">{item.abstract}</p>
                  : <p className="text-muted">ผู้วิจัยยังไม่ได้เพิ่มบทคัดย่อ</p>}
              </section>
              {tags.length > 0 && (
                <p className="flex flex-wrap gap-1.5" aria-label="คำค้น">{tags.map((t) => <span key={t} className="rounded-lg bg-slate-100 px-2 py-1 text-sm text-slate-700">#{t}</span>)}</p>
              )}
            </article>
            <RequestForm researchId={item.id} title={item.title} />
          </div>
          <aside className="flex flex-col gap-4 lg:sticky lg:top-20">
            <section className="hidden flex-col gap-3 rounded-[1.25rem] bg-[#134E4A] p-4 text-white lg:flex">
              <p className="flex items-center gap-2 font-semibold"><LockKey size={22} weight="duotone" /> ไฟล์ฉบับเต็ม</p>
              <p className="text-sm text-white/85">ขออนุญาตก่อนดาวน์โหลด อนุมัติแล้วดาวน์โหลดได้ 7 วัน ไม่เกิน 5 ครั้ง ไฟล์มีลายน้ำ</p>
              <a href="#request" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white font-bold text-[#134E4A] hover:bg-teal-50">ขอดาวน์โหลดไฟล์</a>
            </section>
            <CiteBox text={cite} />
            {related.length > 0 && (
              <section className="rounded-[1.25rem] bg-white p-4 shadow-[0_2px_12px_rgba(15,118,110,0.07)]">
                <h2 className="mb-1 font-semibold">งานวิจัยอื่นในกลุ่มสาระนี้</h2>
                <ul>
                  {related.map((x) => (
                    <li key={x.id} className="border-b border-slate-100 last:border-0">
                      <Link href={`/research/${x.id}`} className="flex min-h-11 flex-col justify-center py-2 hover:text-[#0F766E]">
                        <span className="line-clamp-2 text-sm font-semibold leading-snug">{x.title}</span>
                        <span className="truncate text-xs text-muted">{x.author}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

/** ชื่อผู้วิจัยสำหรับการอ้างอิง (ตัดคำนำหน้าชื่อ) */
function plainName(s: string) {
  return s.replace(/^(นางสาว|นาง|นาย|ว่าที่\s*ร(?:้อย)?\.?\s*ต(?:รี)?\.?\s*(?:หญิง)?|ดร\.)\s*/, "").trim();
}
