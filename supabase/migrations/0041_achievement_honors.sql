-- =====================================================================
-- 0041 ทำเนียบเกียรติยศ (หน้าสาธารณะ /honors)
-- anon อ่านผ่านฟังก์ชัน achievement_honors() เท่านั้น — ไม่มีสิทธิ์อ่านตาราง achievements โดยตรง
-- แสดงเฉพาะผลงานที่ "ยืนยันแล้ว" และผู้บันทึกเลือก "เผยแพร่"
-- PDPA: นักเรียนแสดงเฉพาะชื่อต้น + ชั้น (ไม่มีนามสกุล/คำนำหน้า) · ภาพกิจกรรมเฉพาะเมื่อได้รับความยินยอม
--       เกียรติบัตร (มีชื่อเต็ม) ไม่ส่งออกสู่สาธารณะ
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

create or replace function public.achievement_public_name(p_kind text, p_name text, p_class text, p_first text)
returns text language sql immutable set search_path = public as $$
  select case when p_kind <> 'student' then p_name
    else coalesce(nullif(trim(p_first), ''),
           split_part(regexp_replace(trim(p_name), '^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|นาย|นาง|น\.ส\.)\s*', ''), ' ', 1))
         || case when coalesce(p_class, '') <> '' then ' (' || p_class || ')' else '' end
  end
$$;

create or replace function public.achievement_honors()
returns table (id uuid, category text, level text, result text, result_note text, title text, event_name text, organizer text,
  award_date date, year int, for_school boolean, people jsonb, photos text[])
language sql stable security definer set search_path = public as $$
  select a.id, a.category, a.level, a.result, a.result_note, a.title, a.event_name, a.organizer, a.award_date, a.year, a.for_school,
    coalesce((select jsonb_agg(jsonb_build_object(
        'kind', p.kind, 'role', p.role,
        'name', achievement_public_name(p.kind, p.name, p.class_label, s.first_name)) order by p.seq)
      from achievement_people p left join students s on s.id = p.student_id
      where p.achievement_id = a.id), '[]'::jsonb),
    case when a.photo_consent then a.photos else '{}'::text[] end
  from achievements a
  where a.status = 'verified' and a.publish
  order by a.award_date desc, a.created_at desc
  limit 1000
$$;

revoke all on function public.achievement_honors(), public.achievement_public_name(text, text, text, text) from public;
grant execute on function public.achievement_honors() to anon, authenticated;
grant execute on function public.achievement_public_name(text, text, text, text) to authenticated;
