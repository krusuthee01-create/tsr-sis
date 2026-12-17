import Link from "next/link";
import { CaretLeft } from "@phosphor-icons/react/dist/ssr";
import { HelpButton } from "./help";

export const MODULE_COLORS = {
  home: "#1E3A8A",
  attendance: "#15803D",
  nutrition: "#C2410C",
  care: "#BE185D",
  grades: "#7C3AED",
  sar: "#6D28D9",
  registry: "#0277BD",
  staff: "#0369A1",
  reports: "#7C3AED",
  system: "#334155",
  manual: "#BE185D",
  saraban: "#B91C1C",
  tasks: "#0F766E",
  calendar: "#0E7490",
  worklog: "#4D7C0F",
  work: "#1D4ED8",
  training: "#0E7490",
  supervision: "#9A3412",
  pa: "#3730A3",
  plc: "#047857",
  achievements: "#B45309",
  salary: "#134E4A",
  report: "#7A2448",
  contract: "#0F766E",
} as const;

/** หัวหน้าจอสีประจำโมดูล พร้อมปุ่มย้อนกลับและปุ่ม ? */
export function PageHeader({ title, subtitle, module = "home", help, back, actions }: {
  title: string;
  subtitle?: React.ReactNode;
  module?: keyof typeof MODULE_COLORS;
  help?: string;
  back?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="no-print relative mb-4 overflow-hidden rounded-[1.5rem] px-4 py-4 text-white md:px-6 md:py-5" style={{ background: MODULE_COLORS[module] }}>
      <div className="pointer-events-none absolute -right-14 -top-16 size-48 rounded-full bg-white/15" aria-hidden />
      <div className="relative flex flex-wrap items-center gap-3">
        {back && (
          <Link href={back} aria-label="ย้อนกลับ" className="order-first flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/20 hover:bg-white/30">
            <CaretLeft size={24} weight="bold" />
          </Link>
        )}
        {/* ชื่อหน้ากว้างอย่างน้อย 15rem ไม่ถูกปุ่มบีบ · จอแคบ: ปุ่ม ? อยู่แถวเดียวกับชื่อ ปุ่มคำสั่งลงแถวใหม่เต็มความกว้าง */}
        <div className="order-1 min-w-[min(100%,15rem)] flex-1">
          <h1 className="text-xl font-semibold md:text-2xl">{title}</h1>
          {subtitle && <div className="mt-0.5 text-sm text-white">{subtitle}</div>}
        </div>
        {actions && <div className="order-3 flex w-full flex-wrap gap-2 lg:w-auto">{actions}</div>}
        {help && <div className="order-2 lg:order-4"><HelpButton topic={help} /></div>}
      </div>
    </div>
  );
}

/** หัวรายงานสำหรับตอนพิมพ์ */
export function PrintHeader({ title, school, lines }: { title: string; school: string; lines?: string[] }) {
  return (
    <div className="print-only mb-4 text-center">
      <p style={{ fontSize: "18pt", fontWeight: 700 }}>{title}</p>
      <p style={{ fontSize: "16pt" }}>{school}</p>
      {lines?.map((l) => <p key={l} style={{ fontSize: "14pt" }}>{l}</p>)}
    </div>
  );
}

export function PrintSignatures({ roles }: { roles: { label: string; name?: string | null }[] }) {
  return (
    <div className="print-only mt-10">
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${roles.length}, 1fr)`, gap: "2rem", textAlign: "center", fontSize: "14pt" }}>
        {roles.map((r) => (
          <div key={r.label}>
            <p>ลงชื่อ ......................................................</p>
            <p>({r.name || "......................................................"})</p>
            <p>{r.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
