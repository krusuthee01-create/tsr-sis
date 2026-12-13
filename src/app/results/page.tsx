import Image from "next/image";
import Link from "next/link";
import { withBase } from "@/lib/base-path";
import { REPORT_COLOR } from "@/components/report-card";
import { ResultsView } from "./results-view";

// หน้าสาธารณะ: ผู้ปกครอง/นักเรียนดูผลการเรียน ด้วยเลขประจำตัว + รหัส 6 หลักจากสลิป (ไม่ต้องมีบัญชี)
export const metadata = {
  title: "ผลการเรียนออนไลน์",
  description: "ผู้ปกครองและนักเรียนโรงเรียนอนุบาลเทพสุนทรินทร์ ดูผลการเรียนด้วยรหัสจากสลิป",
  robots: { index: false, follow: false },
};

export default function ResultsPage() {
  return (
    <div className="min-h-dvh bg-[#F7F8FB]">
      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5">
          <Image src={withBase("/icons/logo.png")} alt="" width={44} height={44} className="size-11 shrink-0 rounded-full" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold" style={{ color: REPORT_COLOR }}>ผลการเรียนออนไลน์</span>
            <span className="block truncate text-sm text-slate-500">โรงเรียนอนุบาลเทพสุนทรินทร์</span>
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-5 print:max-w-none print:p-0">
        <ResultsView />
      </main>
      <footer className="no-print mx-auto max-w-3xl px-4 pb-8 text-center text-sm text-slate-500">
        ข้อมูลผลการเรียนเป็นข้อมูลส่วนบุคคล กรุณาเก็บสลิปรหัสไว้เป็นความลับ ·{" "}
        <Link href="/privacy" className="underline">นโยบายความเป็นส่วนตัว</Link>
      </footer>
    </div>
  );
}
