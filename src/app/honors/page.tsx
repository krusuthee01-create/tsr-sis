import Link from "next/link";
import { Medal, Trophy } from "@phosphor-icons/react/dist/ssr";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { CATEGORIES, LEVELS, headline, weight } from "@/lib/achievements";
import { formatThaiDate } from "@/lib/thai-date";
import { PublicFooter, PublicHeader } from "../research/public-shell";

// หน้าสาธารณะ (ไม่ต้องเข้าสู่ระบบ): ทำเนียบเกียรติยศ — ผลงานที่ยืนยันแล้วและผู้บันทึกเลือกเผยแพร่
// ชื่อนักเรียนถูกย่อในฐานข้อมูลแล้ว (achievement_honors) · ภาพเฉพาะที่ได้รับความยินยอม
export const metadata = { title: "ทำเนียบเกียรติยศ", description: "ผลงานและรางวัลของนักเรียน ครู และโรงเรียนอนุบาลเทพสุนทรินทร์" };
export const dynamic = "force-dynamic";

type Honor = {
  id: string; category: string; level: string | null; result: string | null; result_note: string | null; title: string;
  event_name: string | null; organizer: string | null; award_date: string; year: number; for_school: boolean;
  people: { kind: "student" | "staff" | "external"; role: string; name: string }[]; photos: string[];
};

const GROUPS = { student: "นักเรียน", staff: "ครูและบุคลากร", school: "โรงเรียน" } as const;
type Group = keyof typeof GROUPS;
const inGroup = (h: Honor, g: Group) =>
  g === "school" ? h.for_school : h.people.some((p) => p.kind === g && p.role === "awardee");
const HIGH = new Set(["province", "region", "national", "international"]);

async function signPhotos(paths: string[]): Promise<Record<string, string>> {
  const own = [...new Set(paths.filter((p) => !/^https?:\/\//.test(p)))];
  if (!own.length) return {};
  try {
    const { data } = await supabaseAdmin().storage.from("achievement-files").createSignedUrls(own, 3600);
    return Object.fromEntries((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path!, d.signedUrl as string]));
  } catch (e) {
    console.error("honors photos", e instanceof Error ? e.message : e);
    return {};
  }
}

export default async function HonorsPage({ searchParams }: { searchParams: Promise<{ y?: string; g?: string; lv?: string }> }) {
  const sp = await searchParams;
  const sb = await supabaseServer();
  const [{ data, error }, { data: auth }] = await Promise.all([sb.rpc("achievement_honors"), sb.auth.getUser()]);
  if (error) console.error("achievement_honors", error.message);
  const all = (data ?? []) as Honor[];

  const years = [...new Set(all.map((h) => h.year))].sort((a, b) => b - a);
  const y = Number(sp.y);
  const year = years.includes(y) ? y : null;
  const group = (sp.g && sp.g in GROUPS ? sp.g : "") as Group | "";
  const level = sp.lv && LEVELS[sp.lv] ? sp.lv : "";
  const list = all.filter((h) => (!year || h.year === year) && (!group || inGroup(h, group)) && (!level || h.level === level));
  const firstPhoto = list.map((h) => h.photos[0]).filter(Boolean);
  const urls = await signPhotos(firstPhoto);

  const byYear = new Map<number, Honor[]>();
  for (const h of list) byYear.set(h.year, [...(byYear.get(h.year) ?? []), h]);
  for (const items of byYear.values()) items.sort((a, b) => weight(b) - weight(a) || b.award_date.localeCompare(a.award_date));

  const scope = year ? all.filter((h) => h.year === year) : all;
  const students = scope.reduce((n, h) => n + h.people.filter((p) => p.kind === "student" && p.role === "awardee").length, 0);
  const filtered = Boolean(year || group || level);

  return (
    <div className="min-h-dvh bg-[#FBF8F1]">
      <PublicHeader title="ทำเนียบเกียรติยศ" home="/honors" signedIn={Boolean(auth.user)} submitHref="/achievements/new" submitLabel="บันทึกผลงาน" />
      <main className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-5">
        <section className="rounded-[1.5rem] bg-[#7C2D12] px-5 py-6 text-white md:px-8 md:py-8">
          <h1 className="flex items-center gap-2 text-2xl font-bold leading-tight md:text-[2rem]"><Trophy size={32} weight="fill" className="text-amber-300" /> ทำเนียบเกียรติยศ</h1>
          <p className="mt-2 max-w-xl text-white/90">รางวัลและผลงานของนักเรียน ครู และโรงเรียน ที่ผ่านการตรวจสอบแล้ว{year ? ` · ปีการศึกษา ${year}` : ""}</p>
          <dl className="mt-5 grid max-w-2xl grid-cols-3 gap-2">
            <Num label="ผลงานทั้งหมด" value={scope.length} />
            <Num label="ระดับจังหวัดขึ้นไป" value={scope.filter((h) => HIGH.has(h.level ?? "")).length} />
            <Num label="นักเรียนได้รับรางวัล (ครั้ง)" value={students} />
          </dl>
        </section>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรชหน้านี้อีกครั้ง</p>}

        <form method="get" className="grid grid-cols-2 gap-2 rounded-[1.25rem] bg-white p-3 shadow-[0_2px_12px_rgba(124,45,18,0.07)] md:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          <select name="y" defaultValue={year ?? ""} className="field-input" aria-label="ปีการศึกษา">
            <option value="">ทุกปีการศึกษา</option>{years.map((v) => <option key={v} value={v}>ปีการศึกษา {v}</option>)}
          </select>
          <select name="g" defaultValue={group} className="field-input" aria-label="ผลงานของ">
            <option value="">ทุกกลุ่ม</option>{Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select name="lv" defaultValue={level} className="field-input col-span-2 md:col-span-1" aria-label="ระดับ">
            <option value="">ทุกระดับ</option>{Object.entries(LEVELS).sort((a, b) => b[1].rank - a[1].rank).map(([k, v]) => <option key={k} value={k}>ระดับ{v.label}</option>)}
          </select>
          <button type="submit" className="col-span-2 min-h-11 rounded-xl bg-[#9A3412] px-5 font-semibold text-white hover:bg-[#7C2D12] md:col-span-1">แสดง</button>
        </form>
        <p className="-mt-2 text-sm text-muted" aria-live="polite">
          พบ {list.length} รายการ{filtered && <> · <Link href="/honors" className="font-semibold text-[#9A3412] underline">ล้างตัวกรอง</Link></>}
        </p>

        {!list.length ? (
          <div className="rounded-[1.25rem] border-2 border-dashed border-amber-200 bg-white p-8 text-center">
            <p className="font-semibold">{all.length ? "ไม่พบผลงานตามเงื่อนไข" : "ยังไม่มีผลงานที่เผยแพร่"}</p>
            <p className="text-muted">{all.length ? "ลองเลือกปีหรือระดับอื่น" : "เมื่อผลงานผ่านการตรวจสอบและเลือกเผยแพร่ จะแสดงที่นี่"}</p>
          </div>
        ) : [...byYear.entries()].sort((a, b) => b[0] - a[0]).map(([yr, items]) => (
          <section key={yr} aria-labelledby={`y${yr}`} className="flex flex-col gap-3">
            <h2 id={`y${yr}`} className="text-xl font-bold text-[#7C2D12]">ปีการศึกษา {yr} <span className="text-base font-medium text-muted">· {items.length} รายการ</span></h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((h) => <Card key={h.id} h={h} photo={h.photos[0] ? (urls[h.photos[0]] ?? (/^https?:\/\//.test(h.photos[0]) ? h.photos[0] : null)) : null} />)}
            </ul>
          </section>
        ))}
        <p className="text-center text-sm text-muted">เผยแพร่เฉพาะผลงานที่โรงเรียนตรวจสอบแล้ว · ชื่อนักเรียนแสดงเฉพาะชื่อและชั้นเรียน ตามนโยบายคุ้มครองข้อมูลส่วนบุคคล</p>
      </main>
      <PublicFooter />
    </div>
  );
}

function Num({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse rounded-xl bg-white/12 px-3 py-2">
      <dt className="text-sm text-white/85">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value.toLocaleString("th-TH")}</dd>
    </div>
  );
}

function Card({ h, photo }: { h: Honor; photo: string | null }) {
  const awardees = h.people.filter((p) => p.role === "awardee").map((p) => p.name);
  const coaches = h.people.filter((p) => p.role === "coach").map((p) => p.name);
  const line = headline(h);
  return (
    <li className="flex flex-col overflow-hidden rounded-[1.25rem] bg-white shadow-[0_2px_12px_rgba(124,45,18,0.08)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo && <img src={photo} alt={`ภาพกิจกรรม ${h.title}`} loading="lazy" className="aspect-[16/9] w-full object-cover" />}
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        {line && <p className="flex items-center gap-1.5 font-bold text-[#9A3412]"><Medal size={20} weight="fill" className="shrink-0 text-amber-500" />{line}</p>}
        <h3 className="text-lg font-semibold leading-snug">{h.title}</h3>
        {(h.event_name || h.organizer) && <p className="text-sm text-muted">{[h.event_name, h.organizer].filter(Boolean).join(" · ")}</p>}
        {awardees.length > 0 && <p><span className="text-sm text-muted">ผู้ได้รับ: </span>{awardees.join(", ")}</p>}
        {coaches.length > 0 && <p className="text-sm"><span className="text-muted">ครูผู้ฝึกสอน: </span>{coaches.join(", ")}</p>}
        <p className="mt-auto pt-1 text-sm text-muted">{CATEGORIES[h.category]?.short ?? ""}{h.for_school ? " · ผลงานโรงเรียน" : ""} · {formatThaiDate(h.award_date)}</p>
      </div>
    </li>
  );
}
