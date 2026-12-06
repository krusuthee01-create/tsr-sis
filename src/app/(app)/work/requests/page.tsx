import Link from "next/link";
import { redirect } from "next/navigation";
import { Tray } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, EmptyState, LinkTabs } from "@/components/ui";
import { formatThaiDateTime } from "@/lib/thai-date";
import { DecideButtons } from "./decide";

export const metadata = { title: "คำขอดาวน์โหลดงานวิจัย" };

type Req = {
  id: string; status: "pending" | "approved" | "rejected"; requester_name: string; organization: string; requester_role: string | null; contact: string;
  purpose: string; purpose_detail: string | null; created_at: string; decided_by_name: string | null; decided_at: string | null; reason: string | null;
  expires_at: string | null; download_count: number;
  work: { id: string; title: string; staff: { prefix: string | null; first_name: string; last_name: string } | null } | null;
};
const STATUS = { pending: { label: "รออนุมัติ", tone: "amber" }, approved: { label: "อนุมัติแล้ว", tone: "green" }, rejected: { label: "ไม่อนุมัติ", tone: "red" } } as const;

/** ผอ./ผู้ดูแลระบบ: พิจารณาคำขอดาวน์โหลดไฟล์วิจัย (ข้อมูลส่วนบุคคลของผู้ขอ — เห็นเฉพาะผู้มีสิทธิ์อนุมัติ) */
export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const sp = await searchParams;
  const profile = await getProfile();
  if (!profile || !(profile.saraban_role === "director" || profile.roles.includes("admin"))) redirect("/work");
  const s = sp.s === "approved" || sp.s === "rejected" || sp.s === "all" ? sp.s : "pending";
  const sb = await supabaseServer();
  let q = sb.from("research_requests").select("id, status, requester_name, organization, requester_role, contact, purpose, purpose_detail, created_at, decided_by_name, decided_at, reason, expires_at, download_count, work:work_submissions(id, title, staff:staff!work_submissions_staff_id_fkey(prefix, first_name, last_name))")
    .order("created_at", { ascending: s === "pending" }).limit(300);
  if (s !== "all") q = q.eq("status", s);
  const [{ data, error }, { data: counts }] = await Promise.all([q, sb.from("research_requests").select("status")]);
  if (error) console.error("research_requests", error.message);
  const rows = (data ?? []) as unknown as Req[];
  const n = (x: string) => ((counts ?? []) as { status: string }[]).filter((r) => x === "all" || r.status === x).length;
  const now = Date.now();

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader title="คำขอดาวน์โหลดงานวิจัย" module="work" back="/work" help="research" subtitle="ผู้ขอจากภายนอกต้องได้รับอนุมัติก่อนดาวน์โหลด — อนุมัติแล้วดาวน์โหลดได้ภายใน 7 วัน ไม่เกิน 5 ครั้ง ไฟล์มีลายน้ำเลขอ้างอิง" />
      <LinkTabs variant="filter" label="สถานะคำขอ" current={s} tabs={[
        { id: "pending", label: `รออนุมัติ (${n("pending")})`, href: "/work/requests" },
        { id: "approved", label: `อนุมัติแล้ว (${n("approved")})`, href: "/work/requests?s=approved" },
        { id: "rejected", label: `ไม่อนุมัติ (${n("rejected")})`, href: "/work/requests?s=rejected" },
        { id: "all", label: `ทั้งหมด (${n("all")})`, href: "/work/requests?s=all" },
      ]} />
      {!rows.length ? (
        <EmptyState icon={<Tray size={40} className="text-green-500" />} title={s === "pending" ? "ไม่มีคำขอรออนุมัติ" : "ไม่มีคำขอ"}>เมื่อมีผู้ขอดาวน์โหลดงานวิจัย ระบบจะแจ้งเตือนบนมือถือ</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => {
            const st = STATUS[r.status];
            const ref = `R-${r.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
            const expired = r.status === "approved" && r.expires_at && new Date(r.expires_at).getTime() < now;
            const author = r.work?.staff ? `${r.work.staff.prefix ?? ""}${r.work.staff.first_name} ${r.work.staff.last_name}` : "-";
            return (
              <li key={r.id}>
                <Card className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-muted">{ref} · {formatThaiDateTime(r.created_at)}</p>
                      <p className="font-semibold">{r.work ? <Link href={`/work/${r.work.id}`} className="hover:underline">{r.work.title}</Link> : "(งานวิจัยถูกลบแล้ว)"}</p>
                      <p className="text-sm text-muted">ผู้วิจัย {author}</p>
                    </div>
                    <Badge tone={expired ? "gray" : st.tone}>{expired ? "หมดอายุแล้ว" : st.label}</Badge>
                  </div>
                  <dl className="grid gap-x-6 gap-y-1 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">
                    <div><dt className="inline text-muted">ผู้ขอ: </dt><dd className="inline font-semibold">{r.requester_name}</dd>{r.requester_role ? <span className="text-muted"> ({r.requester_role})</span> : null}</div>
                    <div><dt className="inline text-muted">หน่วยงาน: </dt><dd className="inline">{r.organization}</dd></div>
                    <div><dt className="inline text-muted">ติดต่อ: </dt><dd className="inline break-all">{r.contact}</dd></div>
                    <div><dt className="inline text-muted">วัตถุประสงค์: </dt><dd className="inline">{r.purpose}{r.purpose_detail ? ` — ${r.purpose_detail}` : ""}</dd></div>
                  </dl>
                  {r.status !== "pending" && (
                    <p className="text-sm text-muted">
                      {r.status === "approved" ? "อนุมัติ" : "ไม่อนุมัติ"}โดย {r.decided_by_name ?? "-"} · {r.decided_at ? formatThaiDateTime(r.decided_at) : "-"}
                      {r.status === "approved" && ` · ดาวน์โหลดแล้ว ${r.download_count}/5 ครั้ง · ใช้ได้ถึง ${r.expires_at ? formatThaiDateTime(r.expires_at) : "-"}`}
                      {r.reason ? ` · เหตุผล: ${r.reason}` : ""}
                    </p>
                  )}
                  <DecideButtons id={r.id} status={r.status} />
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-center text-sm text-muted">ข้อมูลผู้ขอใช้เพื่อพิจารณาคำขอและตรวจสอบการใช้ผลงานเท่านั้น ระบบลบคำขอที่เก่ากว่า 1 ปีโดยอัตโนมัติ</p>
    </div>
  );
}
