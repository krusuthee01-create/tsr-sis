import { Badge } from "@/components/ui";
import { WORK_STATUS, type WorkStatus } from "@/lib/work";

export function StatusBadge({ status }: { status: WorkStatus }) {
  const s = WORK_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
