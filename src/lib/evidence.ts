// แฟ้มหลักฐานกลาง: รูปแบบข้อมูลจาก staff_evidence (migration 0046) และการจัดกลุ่มตามด้านของ PA2
// ระบบแสดงหลักฐานประกอบเท่านั้น ไม่ให้คะแนนแทนกรรมการ

export type WorkCount = { submitted: number; approved: number; returned: number };
export type WorkKind = "lesson_plan" | "post_teaching" | "teaching_media" | "training";
export type WorkItem = { id: string; kind: WorkKind; title: string; date: string | null; status: string };
export type SupItem = { id: string; date: string; percent: number | null; rating: string | null };

export type StaffEvidence = {
  lesson_plan: WorkCount; post_teaching: WorkCount; teaching_media: WorkCount;
  training: { count: number; hours: number }; plc: { count: number; hours: number };
  achievements: number; supervision: SupItem[]; worklogs: number;
  items: WorkItem[]; plc_items: { title: string; date: string; hours: number | null }[];
  achievement_items: { title: string; date: string }[];
};

const ZERO: WorkCount = { submitted: 0, approved: 0, returned: 0 };
export const EMPTY_EVIDENCE: StaffEvidence = {
  lesson_plan: ZERO, post_teaching: ZERO, teaching_media: ZERO,
  training: { count: 0, hours: 0 }, plc: { count: 0, hours: 0 },
  achievements: 0, supervision: [], worklogs: 0, items: [], plc_items: [], achievement_items: [],
};

export const WORK_KIND_LABEL: Record<WorkKind, string> = {
  lesson_plan: "แผนการจัดการเรียนรู้", post_teaching: "บันทึกหลังสอน", teaching_media: "สื่อการสอน", training: "อบรม / พัฒนาตนเอง",
};
export const WORK_STATUS_LABEL: Record<string, string> = { pending: "รอตรวจ", approved: "อนุมัติแล้ว", returned: "ส่งคืนแก้ไข" };

/** ปีงบประมาณ พ.ศ. Y = 1 ต.ค. (Y−1) ถึง 30 ก.ย. Y (ค.ศ.) */
export function paFiscalRange(year: number): { from: string; to: string } {
  const ce = year - 543;
  return { from: `${ce - 1}-10-01`, to: `${ce}-09-30` };
}

export type EvidenceIcon = "plan" | "post" | "media" | "supervision" | "worklog" | "training" | "plc" | "trophy";
export type EvidenceCard = { key: string; icon: EvidenceIcon; label: string; value: string; sub: string; href: string };
export type EvidenceGroup = { id: "d1" | "d2" | "d3"; title: string; cards: EvidenceCard[] };

const n = (v: unknown) => Number(v ?? 0);
const workCard = (key: WorkKind, icon: EvidenceIcon, c: WorkCount): EvidenceCard => ({
  key, icon, label: WORK_KIND_LABEL[key], value: `${n(c.submitted)} ชิ้น`, sub: `อนุมัติ ${n(c.approved)} · ส่งคืน ${n(c.returned)}`, href: "/work",
});

/** การ์ดหลักฐานจัดตามด้านของแบบ PA2 */
export function paDomainGroups(e: StaffEvidence): EvidenceGroup[] {
  const sup = e.supervision ?? [];
  const last = sup.length ? sup[sup.length - 1] : null;
  return [
    {
      id: "d1", title: "ด้านที่ 1 การจัดการเรียนรู้",
      cards: [
        workCard("lesson_plan", "plan", e.lesson_plan ?? ZERO),
        workCard("post_teaching", "post", e.post_teaching ?? ZERO),
        workCard("teaching_media", "media", e.teaching_media ?? ZERO),
        {
          key: "supervision", icon: "supervision", label: "นิเทศการสอน", value: `${sup.length} ครั้ง`, href: "/supervision",
          sub: last?.percent != null ? `ล่าสุด ${Number(last.percent)}%${last.rating ? ` (${last.rating})` : ""}` : "ยังไม่มีผลประกาศ",
        },
      ],
    },
    {
      id: "d2", title: "ด้านที่ 2 การส่งเสริมและสนับสนุนการจัดการเรียนรู้",
      cards: [{ key: "worklogs", icon: "worklog", label: "บันทึกการปฏิบัติงาน", value: `${n(e.worklogs)} วัน`, sub: "วันที่มีบันทึก", href: "/worklog" }],
    },
    {
      id: "d3", title: "ด้านที่ 3 การพัฒนาตนเองและวิชาชีพ",
      cards: [
        { key: "training", icon: "training", label: "อบรม / พัฒนาตนเอง", value: `${n(e.training?.hours)} ชม.`, sub: `${n(e.training?.count)} ครั้งที่อนุมัติแล้ว`, href: "/training" },
        { key: "plc", icon: "plc", label: "PLC", value: `${n(e.plc?.hours)} ชม.`, sub: `ร่วม ${n(e.plc?.count)} ครั้ง`, href: "/plc" },
        { key: "achievements", icon: "trophy", label: "ผลงาน / รางวัล", value: `${n(e.achievements)} รายการ`, sub: "ที่ตรวจสอบแล้ว", href: "/achievements" },
      ],
    },
  ];
}

/** สรุปสั้นบรรทัดเดียว (ข้ามรายการที่เป็น 0) — ใช้เป็นหัวของการ์ดหลักฐานที่พับไว้ */
export function evidenceSummary(e: StaffEvidence): string[] {
  const parts: [number, string][] = [
    [n(e.lesson_plan?.submitted), "แผนฯ %"],
    [n(e.post_teaching?.submitted), "บันทึกหลังสอน %"],
    [n(e.teaching_media?.submitted), "สื่อ %"],
    [(e.supervision ?? []).length, "นิเทศ % ครั้ง"],
    [n(e.worklogs), "บันทึกงาน % วัน"],
    [n(e.training?.hours), "อบรม % ชม."],
    [n(e.plc?.hours), "PLC % ชม."],
    [n(e.achievements), "ผลงาน %"],
  ];
  return parts.filter(([v]) => v > 0).map(([v, t]) => t.replace("%", String(v)));
}
