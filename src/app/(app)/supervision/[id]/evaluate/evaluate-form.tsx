"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, Field } from "@/components/ui";
import { RATING_TONE, scoreSummary, type Question, type Thresholds } from "@/lib/supervision";
import { saveEvaluation } from "../../actions";

type Init = { scores: Record<string, number>; strengths: string; improvements: string; suggestions: string };
const LEVELS = [5, 4, 3, 2, 1];

/** แบบประเมิน: ตอนที่ 1 คะแนนรายข้อ 1–5 · ตอนที่ 2 จุดเด่น/สิ่งที่ควรพัฒนา/ข้อเสนอแนะ */
export function EvaluateForm({ id, formName, questions, thresholds, initial, canPublish }: {
  id: string; formName: string; questions: Question[]; thresholds: Thresholds; initial: Init; canPublish: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState<Init>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const sum = useMemo(() => scoreSummary(questions, f.scores, thresholds), [questions, f.scores, thresholds]);
  const topics = useMemo(() => [...new Set(questions.map((q) => q.topic))], [questions]);
  const setScore = (qid: string, v: number) => { setSaved(null); setF((x) => ({ ...x, scores: { ...x.scores, [qid]: v } })); };
  const input = "field-input w-full";

  async function save(publish: boolean) {
    if (publish) {
      if (sum.answered < sum.total) {
        const first = questions.find((q) => !f.scores[q.id]);
        if (first) document.getElementById(`q-${first.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        return setError(`ให้คะแนนยังไม่ครบ (${sum.answered} จาก ${sum.total} ข้อ)`);
      }
      if (!f.strengths.trim() || !f.improvements.trim() || !f.suggestions.trim()) return setError("กรุณากรอกจุดเด่น สิ่งที่ควรพัฒนา และข้อเสนอแนะ ให้ครบก่อนประกาศผล");
      if (!window.confirm(`ประกาศผล: ร้อยละ ${sum.percent} ระดับ${sum.rating}\nเมื่อประกาศแล้วครูจะเห็นผลทันทีและแก้ไขไม่ได้`)) return;
    }
    setError(null); setBusy(publish ? "publish" : "draft");
    const r = await saveEvaluation(id, f, publish);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    if (publish) { router.push(`/supervision/${id}`); router.refresh(); return; }
    setSaved("บันทึกร่างแล้ว");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">ตอนที่ 1 — {formName}</h2>
        <p className="text-sm text-muted">5 = ดีมาก · 4 = ดี · 3 = ปานกลาง · 2 = พอใช้ · 1 = ควรปรับปรุง</p>
      </Card>
      {topics.map((t, ti) => (
        <Card key={t} className="flex flex-col gap-3">
          <h3 className="font-bold">{ti + 1}. {t}</h3>
          <ol className="flex flex-col gap-3">
            {questions.filter((q) => q.topic === t).map((q) => (
              <li key={q.id} id={`q-${q.id}`} className="flex flex-col gap-2 border-b border-slate-100 pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm text-slate-800">{q.id} {q.sub}</span>
                <div role="radiogroup" aria-label={`คะแนนข้อ ${q.id}`} className="flex shrink-0 gap-1.5">
                  {LEVELS.map((v) => {
                    const on = f.scores[q.id] === v;
                    return (
                      <button key={v} type="button" role="radio" aria-checked={on} aria-label={`${v} คะแนน`} onClick={() => setScore(q.id, v)}
                        className={`size-11 rounded-xl border-[1.5px] text-base font-bold ${on ? "border-navy-700 bg-navy-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
                        {v}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      ))}

      <Card className="flex flex-col gap-4">
        <h2 className="font-display text-lg font-semibold">ตอนที่ 2 — ผลการนิเทศ</h2>
        <Field label="จุดเด่น" htmlFor="ev-strengths" required>
          <textarea id="ev-strengths" rows={3} className={input} value={f.strengths} onChange={(e) => { setSaved(null); setF({ ...f, strengths: e.target.value }); }} maxLength={5000} />
        </Field>
        <Field label="สิ่งที่ควรพัฒนา" htmlFor="ev-improvements" required>
          <textarea id="ev-improvements" rows={3} className={input} value={f.improvements} onChange={(e) => { setSaved(null); setF({ ...f, improvements: e.target.value }); }} maxLength={5000} />
        </Field>
        <Field label="ข้อเสนอแนะ" htmlFor="ev-suggestions" required>
          <textarea id="ev-suggestions" rows={3} className={input} value={f.suggestions} onChange={(e) => { setSaved(null); setF({ ...f, suggestions: e.target.value }); }} maxLength={5000} />
        </Field>
      </Card>

      {/* แถบสรุปคะแนนติดขอบล่าง (เหนือแถบเมนูมือถือ) */}
      <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur lg:bottom-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto text-sm">
            <span className="font-bold">{sum.raw}/{sum.max}</span> คะแนน · ตอบ {sum.answered}/{sum.total} ข้อ
            {sum.percent !== null && <> · ร้อยละ <b>{sum.percent}</b> {sum.rating && <Badge tone={RATING_TONE[sum.rating] ?? "gray"}>{sum.rating}</Badge>}</>}
          </div>
          {error && <p role="alert" className="w-full text-sm font-semibold text-red-700 sm:order-last">{error}</p>}
          {saved && <p className="text-sm font-semibold text-green-700">{saved}</p>}
          <Button variant="secondary" disabled={Boolean(busy)} onClick={() => save(false)}>{busy === "draft" ? "กำลังบันทึก…" : "บันทึกร่าง"}</Button>
          <Button variant="success" disabled={Boolean(busy) || !canPublish} title={canPublish ? undefined : "ประกาศผลได้ตั้งแต่วันนิเทศ"} onClick={() => save(true)}>
            {busy === "publish" ? "กำลังประกาศ…" : "ประกาศผล"}
          </Button>
        </div>
      </div>
    </div>
  );
}
