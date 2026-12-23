"use client";
// ให้คะแนน: ซ้าย = ระดับที่ครูประเมินตนเอง คำอธิบาย ไฟล์ · ขวา = ระดับของกรรมการ (มือถือซ้อนกันรายข้อ)
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, FloppyDisk } from "@phosphor-icons/react";
import { Button, Card } from "@/components/ui";
import { LEVEL_SCALE, itemKeys, levelOf, totalOf, type CtForm, type SelfData } from "@/lib/contract-eval";
import { saveScore } from "../../../actions";
import { FileList, LevelPicker, type CtFile } from "../../../self/[round]/self-form";

export type SlotScore = { slot: number; name: string; items: Record<string, number>; total: number; comment: string };

const levelLabel = (v: number | undefined) => (v ? `${v} · ${LEVEL_SCALE.find((l) => l.value === v)?.label ?? ""}` : "ยังไม่ระบุ");

export function ScoreForm({ roundId, staffId, form, self, selfSubmitted, files, mySlot, scores, published }: {
  roundId: string; staffId: string; form: CtForm; self: SelfData; selfSubmitted: boolean; files: CtFile[];
  mySlot: number | null; scores: SlotScore[]; published: boolean;
}) {
  const router = useRouter();
  const mine = scores.find((s) => s.slot === mySlot);
  const [items, setItems] = useState<Record<string, number>>(mine?.items ?? {});
  const [comment, setComment] = useState(mine?.comment ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const canEdit = mySlot !== null && !published;
  const total = totalOf(form, items);
  const missing = itemKeys(form).filter((k) => typeof items[k] !== "number").length;
  const selfItems = self.items ?? {};
  const selfTotal = totalOf(form, selfItems);

  async function save() {
    setBusy(true); setError(null); setMsg(null);
    try {
      const r = await saveScore(roundId, staffId, items, comment);
      if (!r.ok) setError(r.error); else { setMsg(`บันทึกคะแนนแล้ว ${r.total.toFixed(2)} คะแนน`); router.refresh(); }
    } catch { setError("บันทึกไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-4">
      {!selfSubmitted && <p className="rounded-2xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">ครูยังไม่ได้ส่งการประเมินตนเอง (ข้อมูลด้านซ้ายอาจยังไม่ครบ) · กรรมการให้คะแนนได้ตามที่สังเกตจริง</p>}
      {published && <p className="rounded-2xl bg-violet-50 p-3 text-sm font-semibold text-violet-900">ประกาศผลแล้ว คะแนนแก้ไขไม่ได้</p>}

      {form.domains.map((d, di) => (
        <Card key={d.key}>
          <h2 className="mb-3 text-lg font-semibold">ด้านที่ {di + 1} {d.title}</h2>
          <ol className="flex flex-col gap-4">
            {d.items.map((it, ii) => (
              <li key={it.key} className="grid gap-3 border-t border-slate-100 pt-3 first:border-0 first:pt-0 md:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <p className="font-semibold">{di + 1}.{ii + 1} {it.title} <span className="text-xs font-normal text-muted">({it.weight} คะแนน)</span></p>
                  <p className="text-sm">ครูประเมินตนเอง: <b>{levelLabel(selfItems[it.key])}</b></p>
                  {self.notes?.[it.key] && <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-2 text-sm">{self.notes[it.key]}</p>}
                  <FileList files={files.filter((f) => f.item_key === it.key)} />
                </div>
                <div className="flex flex-col gap-1">
                  {mySlot !== null && (
                    <>
                      <p className="text-sm font-semibold text-teal-800">ระดับที่ท่านให้</p>
                      <LevelPicker name={`ระดับที่กรรมการให้ ข้อ ${di + 1}.${ii + 1}`} value={items[it.key]} disabled={!canEdit}
                        onChange={(v) => setItems((x) => ({ ...x, [it.key]: v }))} />
                    </>
                  )}
                  {mySlot === null && (
                    <ul className="flex flex-col gap-1 text-sm">
                      {scores.length === 0 ? <li className="text-muted">ยังไม่มีกรรมการให้คะแนน</li>
                        : scores.map((s) => <li key={s.slot}>{s.name}: <b>{levelLabel(s.items[it.key])}</b></li>)}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      ))}

      <Card>
        <h2 className="mb-2 text-lg font-semibold">สรุปของครู</h2>
        <p className="whitespace-pre-wrap text-sm">{self.summary || "-"}</p>
        <FileList files={files.filter((f) => !f.item_key)} />
        <p className="mt-2 text-sm text-muted">คะแนนประเมินตนเอง: {selfTotal === null ? "ยังไม่ครบ" : `${selfTotal.toFixed(2)} (${levelOf(selfTotal)})`}</p>
      </Card>

      {mySlot === null ? (
        <Card>
          <h2 className="mb-2 text-lg font-semibold">คะแนนรวมรายกรรมการ</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {scores.map((s) => (
              <li key={s.slot} className="rounded-xl bg-slate-50 p-2">
                <b>{s.name}</b>: {s.total.toFixed(2)} คะแนน ({levelOf(s.total)})
                {s.comment && <span className="block whitespace-pre-wrap text-muted">{s.comment}</span>}
              </li>
            ))}
            {scores.length === 0 && <li className="text-muted">ยังไม่มีคะแนน</li>}
          </ul>
        </Card>
      ) : (
        <div className="sticky bottom-[calc(var(--nav-h)+1rem)] z-10 flex flex-col gap-2 rounded-2xl border-[1.5px] border-teal-200 bg-white/95 p-3 shadow-lg backdrop-blur">
          <textarea aria-label="ความเห็นของกรรมการ" className="field-input min-h-16 w-full" maxLength={4000} disabled={!canEdit}
            placeholder="ความเห็น / ข้อเสนอแนะ (ไม่บังคับ)" value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-sm">คะแนนที่ท่านให้: <b className="font-display text-xl">{total === null ? "–" : total.toFixed(2)}</b> / 100{total !== null && <> · <b>{levelOf(total)}</b></>}</span>
            {missing > 0 && <span className="text-sm text-amber-800">ยังไม่ได้เลือกระดับ {missing} ข้อ</span>}
          </div>
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
          {msg && <p role="status" className="flex items-center gap-1 text-sm font-semibold text-green-700"><CheckCircle size={18} weight="fill" />{msg}</p>}
          {canEdit && <div><Button disabled={busy || missing > 0} onClick={save}><FloppyDisk size={20} /> {busy ? "กำลังบันทึก…" : mine ? "บันทึกการแก้ไขคะแนน" : "บันทึกคะแนน"}</Button></div>}
        </div>
      )}
    </div>
  );
}
