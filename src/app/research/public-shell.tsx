import Image from "next/image";
import Link from "next/link";
import { House, Plus, SignIn } from "@phosphor-icons/react/dist/ssr";
import { withBase } from "@/lib/base-path";

/** ลิงก์ที่เกี่ยวข้อง (จากระบบคลังวิจัย/คลังสื่อเดิม) */
export const RELATED_LINKS = [
  { title: "เว็บไซต์โรงเรียนอนุบาลเทพสุนทรินทร์", url: "https://sites.google.com/phrae1.go.th/anubantep-2026/home" },
  { title: "ประชาสัมพันธ์โรงเรียน (Facebook)", url: "https://www.facebook.com/PR.Anubantep" },
  { title: "ระบบบริหารจัดการศึกษา (SGS)", url: "https://sgs.bopp-obec.info" },
] as const;

/** ส่วนหัว/ท้ายของหน้าสาธารณะ (คลังวิจัย/คลังสื่อ) — ผู้ที่เข้าสู่ระบบแล้วมีปุ่มกลับหน้า SIS · ไม่มี state ใช้ได้ทั้งคอมโพเนนต์เซิร์ฟเวอร์และเบราว์เซอร์ */
export function PublicHeader({ title, home, signedIn, submitHref, submitLabel }: { title: string; home: string; signedIn: boolean; submitHref: string; submitLabel: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
        <Link href={home} className="flex min-w-0 flex-1 items-center gap-3">
          <Image src={withBase("/icons/logo.png")} alt="" width={44} height={44} className="size-11 shrink-0 rounded-full" />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-navy-800">{title}</span>
            <span className="block truncate text-sm text-muted">โรงเรียนอนุบาลเทพสุนทรินทร์ · สพป.แพร่ เขต 1</span>
          </span>
        </Link>
        {signedIn ? (
          <>
          <Link href="/" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-[1.5px] border-navy-700 px-3.5 font-semibold text-navy-700 hover:bg-navy-50">
            <House size={20} weight="duotone" /> <span className="hidden sm:inline">กลับหน้า SIS</span><span className="sr-only sm:hidden">กลับหน้า SIS</span>
          </Link>
          <Link href={submitHref} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-navy-700 px-3.5 font-semibold text-white hover:bg-navy-800">
            <Plus size={20} weight="bold" /> <span className="hidden sm:inline">{submitLabel}</span><span className="sr-only sm:hidden">{submitLabel}</span>
          </Link>
          </>
        ) : (
          <Link href="/login" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-[1.5px] border-navy-700 px-3.5 font-semibold text-navy-700 hover:bg-navy-50">
            <SignIn size={20} /> <span className="hidden sm:inline">ครูเข้าสู่ระบบ</span><span className="sr-only sm:hidden">ครูเข้าสู่ระบบ</span>
          </Link>
        )}
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="mx-auto flex max-w-6xl flex-col items-center gap-2 px-4 py-6 text-center text-sm text-muted">
      <nav aria-label="ลิงก์ที่เกี่ยวข้อง" className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        {RELATED_LINKS.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-navy-700 hover:underline">{l.title}</a>)}
      </nav>
      <p>โรงเรียนอนุบาลเทพสุนทรินทร์ · ระบบสารสนเทศนักเรียน TSR-SIS · <Link href="/privacy" className="underline">นโยบายความเป็นส่วนตัว</Link></p>
    </footer>
  );
}
