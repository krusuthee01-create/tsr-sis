"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileArrowUp, ShieldCheck, Warning } from "@phosphor-icons/react";
import { Badge, Button, Card } from "@/components/ui";
import { useToast } from "@/components/toast";
import { readWorkbook } from "@/lib/excel";
import { nameKey, roundLabel } from "@/lib/salary";
import { parseLegacy, type LegacyRow } from "@/lib/salary-import";
import { importLegacy } from "../../actions";

export function SalaryImportView({ staff }: { staff: { id: string; name: string }[] }) {
  const [rows, setRows] = useState<LegacyRow[] | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [map, setMap] = useState<Record<string, string>>({});
  const [publish, setPublish] = useState(true);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();

  const byKey = useMemo(() => new Map(staff.map((s) => [nameKey(s.name), s.id])), [staff]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const get = await readWorkbook(f, ["Teachers", "Scores"]);
      const res = parseLegacy(get("Teachers"), get("Scores"));
      setRows(res.rows);
      setIssues(res.issues);
      const m: Record<string, string> = {};
      for (const r of res.rows) if (!(r.key in m)) m[r.key] = byKey.get(r.key) ?? "";
      setMap(m);
    } catch {
      toast("อ่านไฟล์ไม่ได้ กรุณาเลือกไฟล์ Excel (.xlsx)", "error");
    }
  };

  const people = rows ? [...new Map(rows.map((r) => [r.key, r])).values()] : [];
  const unmatched = people.filter((p) => !map[p.key]);
  const rounds = rows ? [...new Set(rows.map((r) => `${r.fiscal_year}-${r.round}`))].sort() : [];

  const run = () => start(async () => {
    if (!rows) return;
    const payload = rows.filter((r) => map[r.key]).map((r) => ({
      staff_id: map[r.key], fiscal_year: r.fiscal_year, round: r.round, rank: r.rank, old_salary: r.old_salary, percent: r.percent,
      inc_amount: r.inc_amount, new_salary: r.new_salary, base_salary: r.base_salary, result: r.result,
    }));
    const res = await importLegacy(payload, publish);
    if (!res.ok) { toast(res.error, "error"); return; }
    toast(`นำเข้าแล้ว ${res.saved} แถว ใน ${res.rounds} รอบ`, "success");
    router.push("/salary/manage");
  });

  return (
    <>
      <Card>
        <p className="mb-3 flex items-start gap-2 rounded-xl bg-[#F0F7F6] px-3 py-2 text-sm text-[#134E4A]">
          <ShieldCheck size={22} weight="duotone" className="mt-0.5 shrink-0" />
          ระบบอ่านไฟล์ในเครื่องของท่าน และส่งเฉพาะชื่อครู รอบ และตัวเลขเงินเดือนขึ้นระบบ — ไม่อ่านคอลัมน์รหัสผ่าน เบอร์โทร และเลขประจำตัวประชาชน
        </p>
        <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center hover:bg-slate-100">
          <FileArrowUp size={36} weight="duotone" className="text-[#134E4A]" />
          <span className="font-semibold">เลือกไฟล์ Excel ของระบบเดิม</span>
          <span className="text-sm text-muted">ดาวน์โหลดจาก Google Sheets: ไฟล์ › ดาวน์โหลด › Microsoft Excel (.xlsx)</span>
          <input type="file" accept=".xlsx,.xls" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
      </Card>

      {rows && (
        <Card>
          <div className="mb-3 flex flex-wrap gap-2">
            <Badge tone="blue">{rows.length} แถว</Badge>
            <Badge tone="gray">{people.length} คน</Badge>
            {rounds.map((k) => { const [y, r] = k.split("-").map(Number); return <Badge key={k} tone="green">{roundLabel(y, r, true)}</Badge>; })}
            {unmatched.length > 0 && <Badge tone="amber">ยังไม่จับคู่ {unmatched.length} คน</Badge>}
          </div>
          <h2 className="mb-2 font-display text-lg font-semibold">จับคู่ชื่อกับทะเบียนครู</h2>
          <div className="divide-y divide-line">
            {people.map((p) => (
              <div key={p.key} className="flex flex-wrap items-center gap-2 py-2">
                <div className="min-w-[12rem] flex-1">
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-xs text-muted">{[p.position, p.standing].filter(Boolean).join(" · ")} · {rows.filter((r) => r.key === p.key).length} รอบ</p>
                </div>
                <select aria-label={`จับคู่ ${p.name}`} className={`h-11 min-w-[14rem] rounded-lg border-[1.5px] px-2 ${map[p.key] ? "border-slate-300 bg-white" : "border-amber-400 bg-amber-50"}`}
                  value={map[p.key] ?? ""} onChange={(e) => setMap({ ...map, [p.key]: e.target.value })}>
                  <option value="">— ไม่นำเข้า —</option>
                  {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            ))}
          </div>
          {issues.length > 0 && (
            <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {issues.map((x) => <p key={x} className="flex items-start gap-1"><Warning size={16} weight="fill" className="mt-0.5 shrink-0" /> {x}</p>)}
            </div>
          )}
          <label className="mt-4 flex min-h-11 items-center gap-2">
            <input type="checkbox" className="size-5" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
            ประกาศผลรอบที่นำเข้าทันที (ครูเห็นประวัติของตนเอง · ไม่ส่งแจ้งเตือน)
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button onClick={run} disabled={pending || !rows.length || unmatched.length === people.length}>
              {pending ? "กำลังนำเข้า…" : `นำเข้า ${rows.filter((r) => map[r.key]).length} แถว`}
            </Button>
            <p className="text-sm text-muted">ผลที่มีอยู่แล้วในรอบเดียวกันของครูคนเดียวกันจะถูกแทนที่</p>
          </div>
        </Card>
      )}
    </>
  );
}
