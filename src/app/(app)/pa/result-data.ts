// ข้อมูลผลการประเมิน (หน้าผล + ใบ PA3) — สิทธิ์ตาม RLS: เจ้าของ กรรมการ ผู้ดูแล
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { memberName, num, PERSON_SELECT, SCORE_SELECT, type CommitteeRow, type ExternalRow, type Person, type ResultRow, type ScoreRow } from "./data";

const UUID = /^[0-9a-f-]{36}$/i;

export async function loadResult(ys: string, staffId: string) {
  if (!/^\d{4}$/.test(ys) || !UUID.test(staffId)) notFound();
  const year = Number(ys);
  const sb = await supabaseServer();
  const [{ data: res }, { data: person }, { data: member }, { data: comm }, { data: sc }] = await Promise.all([
    sb.from("pa_results").select("staff_id, avg, passed, confirmed_at, acknowledged_at, legacy").eq("year", year).eq("staff_id", staffId).maybeSingle(),
    sb.from("staff").select(PERSON_SELECT).eq("id", staffId).maybeSingle(),
    sb.from("pa_members").select("learning_area").eq("year", year).eq("staff_id", staffId).maybeSingle(),
    sb.from("pa_committees").select("staff_id, slot, member_staff, member_external").eq("year", year).eq("staff_id", staffId).order("slot"),
    sb.from("pa_scores").select(SCORE_SELECT).eq("year", year).eq("staff_id", staffId).order("slot"),
  ]);
  if (!res || !person) notFound();
  const committees = (comm ?? []) as CommitteeRow[];
  const extIds = committees.map((c) => c.member_external).filter((x): x is number => x !== null);
  const staffIds = committees.map((c) => c.member_staff).filter((x): x is string => x !== null);
  const [{ data: ext }, { data: ppl }] = await Promise.all([
    extIds.length ? sb.from("pa_externals").select("id, name, position, organization, active").in("id", extIds) : Promise.resolve({ data: [] }),
    staffIds.length ? sb.from("staff").select(PERSON_SELECT).in("id", staffIds) : Promise.resolve({ data: [] }),
  ]);
  const externals = new Map(((ext ?? []) as ExternalRow[]).map((e) => [e.id, e]));
  const people = new Map(((ppl ?? []) as Person[]).map((x) => [x.id, x]));
  const scores = ((sc ?? []) as ScoreRow[]).map((s) => ({
    ...s, total: Number(s.total), part1: num(s.part1), method: num(s.method), quant: num(s.quant), qual: num(s.qual),
  }));
  const r = res as ResultRow;
  const rows = [1, 2, 3].map((slot) => {
    const c = committees.find((x) => x.slot === slot);
    const s = scores.find((x) => x.slot === slot) ?? null;
    const ext = c?.member_external ? externals.get(c.member_external) : undefined;
    const st = c?.member_staff ? people.get(c.member_staff) : undefined;
    return {
      slot, score: s,
      name: s?.evaluator_name || memberName(c, people, externals) || "",
      position: ext ? [ext.position, ext.organization].filter(Boolean).join(" ") : [st?.position, st?.academic_rank].filter(Boolean).join(" "),
      part2: s && s.method !== null && s.quant !== null && s.qual !== null ? Math.round((s.method + s.quant + s.qual) * 100) / 100 : null,
    };
  });
  return {
    year, staffId, person: person as Person, learningArea: (member as { learning_area: string | null } | null)?.learning_area ?? (person as Person).learning_area,
    result: { ...r, avg: Number(r.avg) }, rows,
  };
}
