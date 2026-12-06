import Link from "next/link";
import { CheckCircle, Clock, DownloadSimple, XCircle } from "@phosphor-icons/react/dist/ssr";
import { supabaseServer } from "@/lib/supabase/server";
import { isToken, tokenHash } from "@/lib/research/watermark";
import { formatThaiDateTime } from "@/lib/thai-date";
import { withBase } from "@/lib/base-path";
import { PublicFooter, PublicHeader } from "../../public-shell";
import { CopyLink } from "./copy-link";

export const metadata = { title: "ติดตามคำขอดาวน์โหลดงานวิจัย", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Status = {
  id: string; ref: string; status: "pending" | "approved" | "rejected"; research_id: string; title: string; author: string; requester_name: string;
  created_at: string; decided_at: string | null; reason: string | null; expires_at: string | null; downloads_left: number; available: boolean;
};

/** ลิงก์ติดตามคำขอ (ผู้ขอบันทึกไว้) — แสดงสถานะ และปุ่มดาวน์โหลดเมื่ออนุมัติแล้ว */
export default async function RequestStatus({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ new?: string; err?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const sb = await supabaseServer();
  const { data } = isToken(token) ? await sb.rpc("research_request_status", { p_hash: tokenHash(token) }) : { data: null };
  const r = ((data ?? []) as Status[])[0];
  const expired = r?.status === "approved" && !r.available;

  return (
    <div className="min-h-dvh bg-[#F3F8F7]">
      <PublicHeader title="คลังวิจัยในชั้นเรียนออนไลน์" home="/research" signedIn={false} submitHref="/research" submitLabel="คลังวิจัย" />
      <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6">
        {!r ? (
          <section className="rounded-[1.5rem] bg-white p-6 text-center shadow-[0_2px_12px_rgba(15,118,110,0.08)]">
            <h1 className="text-xl font-bold">ไม่พบคำขอนี้</h1>
            <p className="mt-1 text-muted">ลิงก์อาจไม่ครบ หรือคำขอถูกลบแล้ว (คำขอเก็บไว้ 1 ปี) ส่งคำขอใหม่ได้ที่หน้างานวิจัย</p>
            <Link href="/research" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#0F766E] px-5 font-bold text-white">ไปคลังวิจัย</Link>
          </section>
        ) : (
          <>
            {sp.new && r.status === "pending" && (
              <section role="status" className="flex flex-col gap-2 rounded-[1.25rem] border-2 border-amber-300 bg-amber-50 p-4 text-amber-950">
                <p className="font-bold">ส่งคำขอเรียบร้อยแล้ว — บันทึกลิงก์หน้านี้ไว้</p>
                <p className="text-sm">ระบบไม่ส่งอีเมลแจ้งผล กรุณากลับมาเปิดลิงก์นี้เพื่อตรวจสถานะ และดาวน์โหลดไฟล์เมื่ออนุมัติแล้ว (กดบันทึกบุ๊กมาร์ก หรือคัดลอกลิงก์เก็บไว้)</p>
                <CopyLink />
              </section>
            )}
            <section className="flex flex-col gap-4 rounded-[1.5rem] bg-white p-5 shadow-[0_2px_12px_rgba(15,118,110,0.08)] md:p-6">
              <Progress step={r.status === "pending" ? 2 : 3} bad={r.status === "rejected" || expired} />
              <div className="flex items-start gap-3">
                {r.status === "pending" ? <Clock size={40} weight="duotone" className="shrink-0 text-amber-600" />
                  : r.status === "rejected" || expired ? <XCircle size={40} weight="duotone" className="shrink-0 text-red-600" />
                  : <CheckCircle size={40} weight="duotone" className="shrink-0 text-green-700" />}
                <div>
                  <h1 className="text-xl font-bold">
                    {r.status === "pending" ? "รอผู้อำนวยการพิจารณา" : r.status === "rejected" ? "ไม่อนุมัติคำขอ" : expired ? "ลิงก์ดาวน์โหลดหมดอายุแล้ว" : "อนุมัติแล้ว ดาวน์โหลดได้"}
                  </h1>
                  <p className="text-sm text-muted">เลขอ้างอิง {r.ref} · ยื่นคำขอ {formatThaiDateTime(r.created_at)}</p>
                </div>
              </div>
              <dl className="flex flex-col gap-2">
                <div><dt className="text-sm text-muted">งานวิจัย</dt><dd className="font-semibold"><Link href={`/research/${r.research_id}`} className="hover:underline">{r.title}</Link></dd></div>
                <div><dt className="text-sm text-muted">ผู้วิจัย</dt><dd>{r.author}</dd></div>
                <div><dt className="text-sm text-muted">ผู้ขอ</dt><dd>{r.requester_name}</dd></div>
                {r.decided_at && <div><dt className="text-sm text-muted">พิจารณาเมื่อ</dt><dd>{formatThaiDateTime(r.decided_at)}</dd></div>}
                {r.reason && <div><dt className="text-sm text-muted">{r.status === "rejected" ? "เหตุผล" : "หมายเหตุ"}</dt><dd className="whitespace-pre-line">{r.reason}</dd></div>}
              </dl>
              {sp.err && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">ดาวน์โหลดไม่สำเร็จ — ลิงก์หมดอายุ ครบจำนวนครั้ง หรือไฟล์ไม่พร้อมใช้งาน</p>}
              {r.status === "approved" && r.available && (
                <div className="flex flex-col gap-2 rounded-xl bg-green-50 p-4">
                  <a href={withBase(`/research/request/${token}/file`)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 text-lg font-bold text-white hover:bg-[#115E59]">
                    <DownloadSimple size={22} weight="bold" /> ดาวน์โหลดไฟล์งานวิจัย (PDF)
                  </a>
                  <p className="text-sm text-green-900">ดาวน์โหลดได้อีก {r.downloads_left} ครั้ง ภายใน {r.expires_at ? formatThaiDateTime(r.expires_at) : "-"} · ไฟล์มีลายน้ำเลขอ้างอิง {r.ref}</p>
                </div>
              )}
              {(r.status === "rejected" || expired) && (
                <Link href={`/research/${r.research_id}`} className="inline-flex min-h-11 items-center justify-center rounded-xl border-[1.5px] border-[#0F766E] px-5 font-semibold text-[#0F766E]">ส่งคำขอใหม่</Link>
              )}
            </section>
          </>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}

/** ความคืบหน้าของคำขอ: ส่งคำขอ → ผอ. พิจารณา → ดาวน์โหลด */
function Progress({ step, bad }: { step: 2 | 3; bad: boolean }) {
  const steps = ["ส่งคำขอ", "ผอ. พิจารณา", bad ? "ไม่ได้รับสิทธิ์" : "ดาวน์โหลด"];
  return (
    <ol aria-label="ความคืบหน้าของคำขอ" className="flex items-start">
      {steps.map((t, i) => {
        const n = i + 1;
        const done = n < step || (n === 3 && step === 3 && !bad);
        const cur = n === step && !done;
        const tone = n === 3 && bad && step === 3 ? "bg-red-600 text-white" : done ? "bg-[#0F766E] text-white" : cur ? "bg-amber-500 text-white ring-4 ring-amber-100" : "bg-slate-100 text-slate-500";
        return (
          <li key={t} aria-current={cur ? "step" : undefined} className="relative flex flex-1 flex-col items-center gap-1 text-center">
            {i > 0 && <span aria-hidden className={`absolute right-1/2 top-4 h-1 w-full -translate-y-1/2 ${n <= step ? "bg-[#0F766E]" : "bg-slate-200"}`} />}
            <span className={`relative z-10 flex size-8 items-center justify-center rounded-full text-sm font-bold ${tone}`}>{done ? "✓" : n}</span>
            <span className={`text-sm ${cur || done ? "font-semibold text-slate-900" : "text-muted"}`}>{t}</span>
          </li>
        );
      })}
    </ol>
  );
}
