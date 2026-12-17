// หลักฐานจากระบบ: ตัวเลขจากระบบอื่นในช่วงวันที่ของรอบ (ct_evidence) ให้ครูและกรรมการใช้ประกอบ
import Link from "next/link";
import { Certificate, ChalkboardTeacher, FileText, Notebook, Trophy, UsersFour } from "@phosphor-icons/react/dist/ssr";
import type { Evidence as EvidenceData } from "@/lib/contract-eval";

export function Evidence({ data }: { data: EvidenceData | null }) {
  if (!data) return <p className="text-sm text-muted">ดึงหลักฐานจากระบบไม่สำเร็จ</p>;
  const sup = data.supervision ?? [];
  const lastSup = sup.length ? sup[sup.length - 1] : null;
  const cards = [
    { href: "/work", icon: FileText, label: "ส่งแผน / บันทึกหลังสอน", value: `${data.plans.submitted} ชิ้น`, sub: `อนุมัติ ${data.plans.approved} · ส่งคืน ${data.plans.returned}` },
    { href: "/training", icon: Certificate, label: "อบรม / พัฒนาตนเอง", value: `${Number(data.training_hours)} ชม.`, sub: "ที่อนุมัติแล้ว" },
    { href: "/plc", icon: UsersFour, label: "PLC", value: `${Number(data.plc_hours)} ชม.`, sub: "ร่วมกิจกรรม" },
    { href: "/achievements", icon: Trophy, label: "ผลงาน / รางวัล", value: `${data.achievements} รายการ`, sub: "ที่ตรวจสอบแล้ว" },
    { href: "/supervision", icon: ChalkboardTeacher, label: "นิเทศการสอน", value: `${sup.length} ครั้ง`, sub: lastSup?.percent != null ? `ล่าสุด ${lastSup.percent}%` : "ยังไม่มีผลประกาศ" },
    { href: "/worklog", icon: Notebook, label: "บันทึกการปฏิบัติงาน", value: `${data.worklogs} วัน`, sub: "ที่บันทึกไว้" },
  ];
  return (
    <ul className="grid grid-cols-2 gap-2 md:grid-cols-3">
      {cards.map((c) => (
        <li key={c.href}>
          <Link href={c.href} className="flex h-full min-h-20 items-start gap-2 rounded-2xl border-[1.5px] border-slate-200 bg-white p-3 hover:border-teal-400">
            <c.icon size={24} className="mt-0.5 shrink-0 text-teal-700" aria-hidden />
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-muted">{c.label}</span>
              <span className="block font-display text-lg font-bold">{c.value}</span>
              <span className="block text-xs text-muted">{c.sub}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
