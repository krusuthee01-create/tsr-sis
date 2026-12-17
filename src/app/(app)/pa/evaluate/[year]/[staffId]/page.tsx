import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle, Circle, Printer } from "@phosphor-icons/react/dist/ssr";
import { getProfile, supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Badge, Card, LinkButton } from "@/components/ui";
import { withBase } from "@/lib/base-path";
import { expectedLevel, fmt2, resultOf, ROUNDS, SLOT_LABELS } from "@/lib/pa";
import { fullName } from "../../../../work/data";
import {
  fileHref, isPaAdmin, memberName, num, PERSON_SELECT, SCORE_SELECT, SUB_SELECT,
  type CommitteeRow, type ExternalRow, type Person, type ResultRow, type ScoreRow, type SubRow,
} from "../../../data";
import { ConfirmBox, Pa2Form } from "../../pa2-form";
import { PaEvidenceCard } from "../../../evidence-card";

export const metadata = { title: "ประเมินตามแบบ PA2" };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function EvaluatePage({ params, searchParams }: { params: Promise<{ year: string; staffId: string }>; searchParams: Promise<{ slot?: string }> }) {
  const [{ year: ys, staffId }, sp] = await Promise.all([params, searchParams]);
  if (!/^\d{4}$/.test(ys) || !UUID.test(staffId)) notFound();
  const year = Number(ys);
  const [profile, sb] = await Promise.all([getProfile(), supabaseServer()]);
  const me = profile?.id ?? "";
  const admin = isPaAdmin(profile);

  const [{ data: comm }, { data: person }, { data: member }] = await Promise.all([
    sb.from("pa_committees").select("staff_id, slot, member_staff, member_external").eq("year", year).eq("staff_id", staffId).order("slot"),
    sb.from("staff").select(PERSON_SELECT).eq("id", staffId).maybeSingle(),
    sb.from("pa_members").select("evaluate, learning_area").eq("year", year).eq("staff_id", staffId).maybeSingle(),
  ]);
  const committees = (comm ?? []) as CommitteeRow[];
  const mySlots = committees.filter((c) => c.member_staff === me).map((c) => c.slot);
  if (!admin && !mySlots.length) redirect("/pa");
  if (!person || !member) notFound();
  const p = person as Person;

  const extIds = committees.map((c) => c.member_external).filter((x): x is number => x !== null);
  const staffIds = committees.map((c) => c.member_staff).filter((x): x is string => x !== null);
  const [{ data: ext }, { data: ppl }, { data: sc }, { data: subs }, { data: res }] = await Promise.all([
    extIds.length ? sb.from("pa_externals").select("id, name, position, organization, active").in("id", extIds) : Promise.resolve({ data: [] }),
    staffIds.length ? sb.from("staff").select(PERSON_SELECT).in("id", staffIds) : Promise.resolve({ data: [] }),
    sb.from("pa_scores").select(SCORE_SELECT).eq("year", year).eq("staff_id", staffId).order("slot"),
    sb.from("pa_submissions").select(SUB_SELECT).eq("year", year).eq("staff_id", staffId).neq("status", "returned").order("created_at", { ascending: false }),
    sb.from("pa_results").select("staff_id, avg, passed, confirmed_at, acknowledged_at, legacy").eq("year", year).eq("staff_id", staffId).maybeSingle(),
  ]);
  const externals = new Map(((ext ?? []) as ExternalRow[]).map((e) => [e.id, e]));
  const people = new Map(((ppl ?? []) as Person[]).map((x) => [x.id, x]));
  const scores = ((sc ?? []) as ScoreRow[]).map((s) => ({ ...s, total: Number(s.total), method: num(s.method), quant: num(s.quant), qual: num(s.qual) }));
  const result = res as ResultRow | null;
  const confirmed = Boolean(result);

  // ช่องที่แสดง: กรรมการ → ช่องของตนเอง · ผู้ดูแล → เลือกได้ (?slot=) ค่าเริ่มต้นช่องของตนเอง หรือช่องแรกที่ยังไม่มีคะแนน
  const allowed = admin ? [1, 2, 3] : mySlots;
  const want = Number(sp.slot);
  const slot = allowed.includes(want) ? want : mySlots[0] ?? [1, 2, 3].find((s) => !scores.some((x) => x.slot === s)) ?? 1;
  const cur = scores.find((s) => s.slot === slot) ?? null;
  const comm4slot = committees.find((c) => c.slot === slot);
  const evaluator = memberName(comm4slot, people, externals);
  const exp = expectedLevel(p.academic_rank, p.position);
  const live = resultOf(scores.map((s) => s.total));
  const files = ((subs ?? []) as unknown as SubRow[]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <PageHeader title="ประเมินตามแบบ PA2" module="pa" back={admin ? `/pa?y=${year}&t=overview` : `/pa?y=${year}&t=evaluate`}
        subtitle={`${fullName(p)} · ปีงบประมาณ ${year}`}
        actions={confirmed ? <LinkButton href={`/pa/result/${year}/${staffId}`} variant="secondary"><Printer size={20} /> ผล / ใบ PA3</LinkButton> : undefined} />

      <Card className="grid gap-3 md:grid-cols-2">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted">ผู้รับการประเมิน</dt><dd className="font-semibold">{fullName(p)}</dd>
          <dt className="text-muted">ตำแหน่ง</dt><dd>{[p.position, p.academic_rank].filter(Boolean).join(" ") || "ครู"}</dd>
          <dt className="text-muted">กลุ่มสาระ</dt><dd>{(member as { learning_area: string | null }).learning_area ?? p.learning_area ?? "-"}</dd>
          <dt className="text-muted">ระดับที่คาดหวัง</dt><dd><Badge tone="purple">{exp.level}</Badge></dd>
        </dl>
        <div>
          <p className="mb-1 text-sm font-semibold">เอกสารที่ส่ง</p>
          <div className="flex flex-wrap gap-2">
            {ROUNDS.map((r) => {
              const f = files.find((s) => s.round === r);
              return f ? (
                <a key={r} href={f.drive_file_id ? withBase(fileHref(f)) : fileHref(f)} target="_blank" rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 rounded-lg border-[1.5px] border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50">
                  <CheckCircle size={18} weight="fill" className="text-green-600" aria-hidden /> เปิด {r}
                </a>
              ) : <span key={r} className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-slate-100 px-3 text-sm text-muted"><Circle size={18} aria-hidden /> {r} ยังไม่ส่ง</span>;
            })}
          </div>
        </div>
      </Card>

      <PaEvidenceCard staffId={staffId} year={year} note="ใช้ประกอบการพิจารณาเท่านั้น ระบบไม่ได้คิดเป็นคะแนน" />

      {admin && (
        <Card>
          <div className="mb-3 grid gap-2 sm:grid-cols-3" role="tablist" aria-label="กรรมการ">
            {[1, 2, 3].map((s) => {
              const c = committees.find((x) => x.slot === s);
              const sco = scores.find((x) => x.slot === s);
              return (
                <Link key={s} role="tab" aria-selected={s === slot} href={`/pa/evaluate/${year}/${staffId}?slot=${s}`}
                  className={`flex min-h-14 flex-col justify-center rounded-xl border-[1.5px] px-3 py-2 ${s === slot ? "border-indigo-700 bg-indigo-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                  <span className="text-xs text-muted">{SLOT_LABELS[s]}</span>
                  <span className="font-semibold">{memberName(c, people, externals) ?? <span className="text-amber-800">ยังไม่แต่งตั้ง</span>}</span>
                  <span className="text-sm">{sco ? <b className="text-green-800">{fmt2(sco.total)} คะแนน{sco.legacy ? " (ระบบเดิม)" : ""}</b> : <span className="text-muted">ยังไม่ประเมิน</span>}</span>
                </Link>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
            <p className="min-w-0 flex-1 text-sm">
              {confirmed ? <>ยืนยันผลแล้ว: <b>{result!.passed ? "ผ่านเกณฑ์" : "ไม่ผ่านเกณฑ์"}</b> คะแนนเฉลี่ย <b>{fmt2(Number(result!.avg))}</b></>
                : live ? <>ผลคำนวณ: <b>{live.passed ? "ผ่านเกณฑ์" : "ไม่ผ่านเกณฑ์"}</b> เฉลี่ย <b>{fmt2(live.avg)}</b> (ทุกท่าน ≥ 70 และเฉลี่ย ≥ 70)</>
                : <>กรรมการบันทึกแล้ว {scores.length}/3 ท่าน</>}
            </p>
            <ConfirmBox year={year} staffId={staffId} confirmed={confirmed} ready={scores.length === 3} avg={live?.avg ?? null} passed={live?.passed ?? null} />
          </div>
        </Card>
      )}

      {!member.evaluate ? (
        <Card><p>ผู้รับการประเมินท่านนี้ประเมินโดยเขตพื้นที่ ไม่ต้องประเมินในระบบโรงเรียน</p></Card>
      ) : !comm4slot ? (
        <Card><p>ยังไม่ได้แต่งตั้ง{SLOT_LABELS[slot]} — <Link href={`/pa/settings?y=${year}`} className="font-semibold text-navy-700 underline">แต่งตั้งในหน้าตั้งค่า</Link></p></Card>
      ) : cur?.legacy ? (
        <Card>
          <p className="font-semibold">คะแนนจากระบบเดิม: {fmt2(cur.total)} คะแนน</p>
          <p className="text-sm text-muted">ระบบเดิมเก็บเฉพาะคะแนนรวม จึงไม่มีรายละเอียดรายข้อ{!confirmed && " · ลบแล้วประเมินใหม่ได้ด้วยแบบ PA2 ด้านล่าง"}</p>
          {!confirmed && <div className="mt-3"><Pa2Form key={`${slot}-legacy`} year={year} staffId={staffId} slot={slot} initial={null} readOnly={false} canDelete evaluator={`${SLOT_LABELS[slot]} · ${evaluator ?? ""}`} /></div>}
        </Card>
      ) : (
        <>
          {admin && comm4slot.member_external && !cur && <p className="rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-950">กรรมการท่านนี้เป็นบุคคลภายนอก — ผู้ดูแลกรอกคะแนนแทนตามแบบที่กรรมการลงนาม</p>}
          {confirmed && <p className="rounded-xl bg-green-50 px-3 py-2 text-sm font-semibold text-green-900">ยืนยันผลแล้ว — แสดงแบบอ่านอย่างเดียว</p>}
          <Pa2Form key={`${slot}-${cur?.updated_at ?? "new"}`} year={year} staffId={staffId} slot={slot} readOnly={confirmed} canDelete={Boolean(cur) && !confirmed}
            evaluator={`${SLOT_LABELS[slot]} · ${evaluator ?? ""}`}
            initial={cur ? {
              workload_ok: cur.workload_ok, items: cur.items ?? {}, method: cur.method, quant: cur.quant, qual: cur.qual,
              strengths: cur.strengths ?? "", improvements: cur.improvements ?? "", comments: cur.comments ?? "",
            } : null} />
        </>
      )}
    </div>
  );
}
