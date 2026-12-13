"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowsClockwise, ChatText, Eye, Key, MagnifyingGlass } from "@phosphor-icons/react";
import { Badge, Button, Card } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ensureCodes, resetCode, saveComment } from "../actions";
import type { RosterRow } from "./load";

const MAROON = "#7A2448";

function summaryText(c: NonNullable<RosterRow["card"]>) {
  const s = c.summary;
  if (c.mode === "p46") return s.gpa != null ? `GPA ${s.gpa.toFixed(2)}` : "ยังไม่มีเกรดเฉลี่ย";
  return s.level || "-";
}

export function ClassView({ classroom, term, roster, canEdit, missingCodes }: {
  classroom: number; term: { year: number; term: number } | null; roster: RosterRow[]; canEdit: boolean; missingCodes: number;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const withCard = roster.filter((r) => r.card).length;
  const viewed = roster.filter((r) => r.viewed).length;
  const list = q ? roster.filter((r) => r.name.includes(q) || r.student_code.includes(q)) : roster;

  const makeCodes = () => start(async () => {
    const r = await ensureCodes(classroom);
    if (r.ok) toast(`สร้างรหัสแล้ว ${r.count} คน`); else toast(r.error, "error");
  });

  return (
    <>
      <Card className="mb-4">
        <dl className="grid grid-cols-3 gap-3 text-center">
          <div><dt className="text-sm text-muted">มีผลการเรียน</dt><dd className="font-display text-2xl font-semibold">{withCard}<span className="text-base text-muted">/{roster.length}</span></dd></div>
          <div><dt className="text-sm text-muted">มีรหัสแล้ว</dt><dd className="font-display text-2xl font-semibold">{roster.length - missingCodes}<span className="text-base text-muted">/{roster.length}</span></dd></div>
          <div><dt className="text-sm text-muted">ผู้ปกครองเปิดดู</dt><dd className="font-display text-2xl font-semibold" style={{ color: MAROON }}>{viewed}</dd></div>
        </dl>
        {canEdit && missingCodes > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-[#FBF2F5] px-3 py-2.5">
            <Key size={22} weight="duotone" style={{ color: MAROON }} />
            <p className="min-w-0 flex-1 text-sm">ยังไม่มีรหัสดูผล {missingCodes} คน — สร้างรหัสก่อนพิมพ์สลิปให้ผู้ปกครอง</p>
            <Button onClick={makeCodes} disabled={pending} style={{ background: MAROON }}>สร้างรหัส {missingCodes} คน</Button>
          </div>
        )}
      </Card>

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">ค้นหานักเรียน</span>
          <MagnifyingGlass size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ชื่อหรือเลขประจำตัว"
            className="min-h-11 w-full rounded-xl border-[1.5px] border-slate-300 bg-white pl-9 pr-3" />
        </label>
        {canEdit && (
          <Button variant="secondary" onClick={() => setShown((v) => !v)} aria-pressed={shown}>
            <Eye size={20} /> {shown ? "ซ่อนรหัส" : "แสดงรหัส"}
          </Button>
        )}
      </div>

      <ul className="flex flex-col gap-2">
        {list.map((r) => (
          <li key={r.id} className="rounded-[var(--radius-card)] bg-white px-4 py-3 shadow-[0_2px_12px_rgba(60,20,40,0.07)]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="w-7 text-right tabular-nums text-muted">{r.number ?? "-"}</span>
              <div className="min-w-0 flex-1 basis-40">
                <p className="font-semibold leading-snug">{r.name}</p>
                <p className="text-sm text-muted">
                  เลขประจำตัว {r.student_code || "-"}
                  {canEdit && <> · <span className="whitespace-nowrap">รหัส <span className="tabular-nums tracking-wider text-ink">{r.code ? (shown ? r.code : "••••••") : "ยังไม่มี"}</span></span></>}
                </p>
              </div>
              <div className="flex basis-full flex-wrap items-center gap-1.5 pl-10 sm:basis-auto sm:pl-0">
                {r.card ? (
                  <>
                    <span className="text-sm font-semibold" style={{ color: MAROON }}>{summaryText(r.card)}</span>
                    {r.card.flags > 0 && <Badge tone="amber">ติดตาม {r.card.flags}</Badge>}
                    {!r.card.summary.complete && <Badge tone="gray">ผลยังไม่ครบ</Badge>}
                  </>
                ) : <Badge tone="gray">ยังไม่มีผล</Badge>}
                {r.viewed ? <Badge tone="green">เปิดดูแล้ว {r.viewed.times} ครั้ง</Badge> : term && r.card ? <Badge tone="gray">ยังไม่เปิดดู</Badge> : null}
              </div>
            </div>
            <div className="mt-1 -ml-2 flex flex-wrap pl-10 sm:ml-0">
              {r.card && term && (
                <Link href={`/report-cards/${classroom}/${r.id}?y=${term.year}&t=${term.term}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold hover:bg-slate-50" style={{ color: MAROON }}>
                  <Eye size={18} /> ดูบัตรรายงาน
                </Link>
              )}
              {canEdit && r.card && term && (
                <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <ChatText size={18} /> {r.card.comment ? "แก้ความเห็นครู" : "เขียนความเห็นครู"}
                </button>
              )}
              {canEdit && r.code && <ResetButton student={r} classroom={classroom} />}
            </div>
            {open === r.id && term && r.card && (
              <CommentEditor key={r.id} initial={r.card.comment ?? ""} onDone={() => setOpen(null)}
                save={(text) => saveComment(term.year, term.term, r.id, text, classroom)} />
            )}
            {open !== r.id && r.card?.comment && <p className="mt-1 pl-10 text-sm text-slate-600">“{r.card.comment}”</p>}
          </li>
        ))}
      </ul>
      {list.length === 0 && <p className="py-6 text-center text-muted">ไม่พบนักเรียนที่ค้นหา</p>}
    </>
  );
}

function ResetButton({ student, classroom }: { student: RosterRow; classroom: number }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = () => {
    if (!confirm(`สร้างรหัสใหม่ให้ ${student.name}?\nรหัสเดิมในสลิปจะใช้ไม่ได้ทันที ต้องพิมพ์สลิปใหม่ให้ผู้ปกครอง`)) return;
    start(async () => {
      const r = await resetCode(student.id, classroom);
      if (r.ok) toast(`รหัสใหม่ของ ${student.name}: ${r.code}`); else toast(r.error, "error");
    });
  };
  return (
    <button type="button" onClick={run} disabled={pending}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
      <ArrowsClockwise size={18} /> สร้างรหัสใหม่
    </button>
  );
}

function CommentEditor({ initial, save, onDone }: { initial: string; save: (t: string) => Promise<{ ok: true } | { ok: false; error: string }>; onDone: () => void }) {
  const toast = useToast();
  const [text, setText] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <div className="mt-2 pl-10">
      <label className="mb-1 block text-sm font-semibold" htmlFor="comment">ความเห็นครูประจำชั้น (ไม่บังคับ) ผู้ปกครองจะเห็นในบัตรรายงาน</label>
      <textarea id="comment" value={text} onChange={(e) => setText(e.target.value)} maxLength={600} rows={3}
        className="w-full rounded-xl border-[1.5px] border-slate-300 bg-white px-3 py-2" placeholder="เช่น ตั้งใจเรียน ควรฝึกอ่านออกเสียงที่บ้านวันละ 10 นาที" />
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <span className="flex-1 text-xs text-muted">{text.length}/600</span>
        <Button variant="ghost" onClick={onDone}>ยกเลิก</Button>
        <Button disabled={pending} style={{ background: MAROON }} onClick={() => start(async () => {
          const r = await save(text);
          if (r.ok) { toast(text.trim() ? "บันทึกความเห็นแล้ว" : "ลบความเห็นแล้ว"); onDone(); } else toast(r.error, "error");
        })}>บันทึกความเห็น</Button>
      </div>
    </div>
  );
}
