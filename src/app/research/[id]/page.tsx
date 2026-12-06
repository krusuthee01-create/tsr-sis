import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, DownloadSimple, Eye } from "@phosphor-icons/react/dist/ssr";
import { supabaseServer } from "@/lib/supabase/server";
import { formatThaiDate } from "@/lib/thai-date";
import { PublicFooter, PublicHeader } from "../public-shell";
import type { ResearchItem } from "../research-view";
import { RequestForm } from "./request-form";

export const dynamic = "force-dynamic";

async function load(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const sb = await supabaseServer();
  const [{ data }, { data: auth }] = await Promise.all([sb.rpc("research_library"), sb.auth.getUser()]);
  const item = ((data ?? []) as ResearchItem[]).find((r) => r.id === id) ?? null;
  return item ? { item, sb, signedIn: Boolean(auth.user) } : null;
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
  const { item, sb, signedIn } = r;
  const { data: views } = await sb.rpc("research_hit", { p_id: id });
  const tags = (item.tags ?? "").split(/[,،]/).map((t) => t.trim()).filter(Boolean);
  return (
    <div className="min-h-dvh bg-[#F3F8F7]">
      <PublicHeader title="คลังวิจัยในชั้นเรียนออนไลน์" home="/research" signedIn={signedIn} submitHref="/work/new?kind=research" submitLabel="ส่งงานวิจัย" />
      <main className="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-5">
        <Link href="/research" className="inline-flex min-h-11 items-center gap-1.5 self-start font-semibold text-navy-700 hover:underline"><ArrowLeft size={18} /> กลับคลังวิจัย</Link>
        <article className="flex flex-col gap-4 rounded-[1.5rem] bg-white p-5 shadow-[0_2px_12px_rgba(15,118,110,0.08)] md:p-7">
          <div className="flex flex-wrap gap-2 text-sm">
            {item.research_type && <span className={`rounded-full px-2.5 py-0.5 font-bold ${item.research_type.includes("5") ? "bg-amber-100 text-amber-900" : "bg-teal-100 text-teal-900"}`}>{item.research_type}</span>}
            <span className="inline-flex items-center gap-1 text-muted"><Eye size={16} /> เข้าชม {Number(views ?? item.views).toLocaleString("th-TH")} ครั้ง</span>
            <span className="inline-flex items-center gap-1 text-muted"><DownloadSimple size={16} /> ขอไฟล์ {item.downloads.toLocaleString("th-TH")} ครั้ง</span>
          </div>
          <h1 className="text-xl font-bold leading-snug text-[#134E4A] md:text-2xl">{item.title}</h1>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <Info label="ผู้วิจัย" value={item.author} />
            {item.learning_area && <Info label="กลุ่มสาระการเรียนรู้" value={item.learning_area} />}
            {item.grade_label && <Info label="ระดับชั้น" value={item.grade_label} />}
            <Info label="ภาคเรียน/ปีการศึกษา" value={`${item.term}/${item.year}`} />
            <Info label="วันที่เผยแพร่" value={formatThaiDate(item.published)} />
            {tags.length > 0 && <Info label="คำค้น" value={tags.map((t) => `#${t}`).join("  ")} />}
          </dl>
          <section>
            <h2 className="mb-1 font-semibold">บทคัดย่อ</h2>
            {item.abstract ? <p className="whitespace-pre-line leading-relaxed text-slate-800">{item.abstract}</p>
              : <p className="text-muted">ผู้วิจัยยังไม่ได้เพิ่มบทคัดย่อ</p>}
          </section>
        </article>
        <RequestForm researchId={item.id} title={item.title} />
      </main>
      <PublicFooter />
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
