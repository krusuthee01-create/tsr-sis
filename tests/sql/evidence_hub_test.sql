-- ทดสอบแฟ้มหลักฐานกลาง (ข้อมูลสมมติทั้งหมด)
-- สิทธิ์: เจ้าของ ผู้ดูแล กรรมการ PA ผู้นิเทศ (อนุมัติแล้ว) กรรมการอัตราจ้าง (รอบไม่ใช่ร่าง) · คนอื่นไม่ได้
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'admin@example.com', '{"full_name":"ผู้ดูแล ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teacher@example.com', '{"full_name":"ครูเจ้าของ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'pacom@example.com', '{"full_name":"กรรมการพีเอ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'sup@example.com', '{"full_name":"ผู้นิเทศ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000b3', 'suppend@example.com', '{"full_name":"ผู้นิเทศรอ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'ctcom@example.com', '{"full_name":"กรรมการจ้าง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000f1', 'other@example.com', '{"full_name":"ครูอื่น ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.as_root() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', false); end $$;
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;
update public.staff set approved = true, active = true, position = 'ครู';
update public.staff set roles = array['admin'] where email = 'admin@example.com';

-- ข้อมูลของครูเจ้าของ (ปีงบประมาณ 2569 = 2025-10-01..2026-09-30)
insert into public.work_submissions (kind, staff_id, year, term, title, status, submitted_at) values
  ('lesson_plan', pg_temp.sid('teacher@example.com'), 2568, 2, 'แผนที่ 1', 'approved', '2025-11-10'),
  ('lesson_plan', pg_temp.sid('teacher@example.com'), 2568, 2, 'แผนที่ 2', 'returned', '2025-11-20'),
  ('lesson_plan', pg_temp.sid('teacher@example.com'), 2568, 2, 'แผนร่าง', 'draft', null),
  ('lesson_plan', pg_temp.sid('teacher@example.com'), 2567, 2, 'แผนนอกช่วง', 'approved', '2025-01-10'),
  ('post_teaching', pg_temp.sid('teacher@example.com'), 2568, 2, 'บันทึกหลังสอน 1', 'pending', '2025-12-01'),
  ('teaching_media', pg_temp.sid('teacher@example.com'), 2568, 2, 'สื่อเกม', 'approved', '2025-12-05');
insert into public.work_submissions (kind, staff_id, year, term, title, status, submitted_at, start_date, hours) values
  ('training', pg_temp.sid('teacher@example.com'), 2568, 2, 'อบรมออนไลน์', 'approved', '2025-12-10', '2025-12-10', 6),
  ('training', pg_temp.sid('teacher@example.com'), 2568, 2, 'อบรมรอตรวจ', 'pending', '2025-12-11', '2025-12-11', 3);
insert into public.work_logs (staff_id, log_date, category, detail) values
  (pg_temp.sid('teacher@example.com'), '2025-12-01', 'teaching', 'สอน'),
  (pg_temp.sid('teacher@example.com'), '2025-12-01', 'duty', 'เวร'),
  (pg_temp.sid('teacher@example.com'), '2025-12-02', 'teaching', 'สอน');
insert into public.pa_committees (year, staff_id, slot, member_staff) values
  (2569, pg_temp.sid('teacher@example.com'), 1, pg_temp.sid('pacom@example.com'));
insert into public.supervision_bookings (year, term, staff_id, obs_date, start_time, end_time, room_label, subject_label, status, supervisor_id) values
  (2568, 2, pg_temp.sid('teacher@example.com'), '2025-12-15', '09:00', '10:00', 'ป.1/1', 'ภาษาไทย', 'confirmed', pg_temp.sid('sup@example.com')),
  (2568, 2, pg_temp.sid('teacher@example.com'), '2025-12-16', '09:00', '10:00', 'ป.1/1', 'ภาษาไทย', 'pending', pg_temp.sid('suppend@example.com'));
update public.supervision_bookings set plan_work_id = (select id from public.work_submissions where title = 'แผนที่ 1') where status = 'confirmed';
insert into public.ct_rounds (year, title, start_date, end_date, status, form) values (2569, 'รอบร่าง', '2025-10-01', '2026-09-30', 'draft', '{}');
insert into public.ct_members (round_id, staff_id) select id, pg_temp.sid('teacher@example.com') from public.ct_rounds;
insert into public.ct_committees (round_id, staff_id, slot, member_staff)
  select id, pg_temp.sid('teacher@example.com'), 1, pg_temp.sid('ctcom@example.com') from public.ct_rounds;
create temp table t as select pg_temp.sid('teacher@example.com') as tid;
grant select on t to authenticated;

-- evidence_core เรียกตรงไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ begin
  perform public.evidence_core((select tid from t), '2025-10-01', '2026-09-30');
  raise exception 'authenticated ต้องเรียก evidence_core ไม่ได้';
exception when insufficient_privilege then null; end $$;

-- ตัวเลขถูกต้อง (ผู้ดูแล)
do $$ declare e jsonb := public.staff_evidence((select tid from t), '2025-10-01', '2026-09-30'); begin
  if (e #>> '{lesson_plan,submitted}')::int <> 2 then raise exception 'แผนที่ส่งในช่วงต้องเป็น 2 (ไม่นับร่าง/นอกช่วง) ได้ %', e->'lesson_plan'; end if;
  if (e #>> '{lesson_plan,approved}')::int <> 1 or (e #>> '{lesson_plan,returned}')::int <> 1 then raise exception 'อนุมัติ 1 ส่งคืน 1'; end if;
  if (e #>> '{post_teaching,submitted}')::int <> 1 then raise exception 'บันทึกหลังสอน 1'; end if;
  if (e #>> '{teaching_media,approved}')::int <> 1 then raise exception 'สื่ออนุมัติ 1'; end if;
  if (e #>> '{training,hours}')::numeric <> 6 or (e #>> '{training,count}')::int <> 1 then raise exception 'อบรมอนุมัติ 1 ครั้ง 6 ชม. ได้ %', e->'training'; end if;
  if (e->>'worklogs')::int <> 2 then raise exception 'บันทึกปฏิบัติงานนับเป็นวัน = 2 ได้ %', e->'worklogs'; end if;
  if jsonb_array_length(e->'items') <> 6 then raise exception 'รายการงานในช่วง (ไม่นับร่าง/นอกช่วง) = 6 ได้ %', jsonb_array_length(e->'items'); end if;
  if (e #>> '{plc,count}')::int <> 0 or (e->>'achievements')::int <> 0 or jsonb_array_length(e->'supervision') <> 0 then raise exception 'ไม่มีข้อมูลต้องเป็น 0'; end if;
end $$;

-- เจ้าของ กรรมการ PA ผู้นิเทศ (อนุมัติแล้ว) เรียกได้ และอ่านงานต้นทางได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin perform public.staff_evidence((select tid from t), '2025-10-01', '2026-09-30'); end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  perform public.staff_evidence((select tid from t), '2025-10-01', '2026-09-30');
  if (select count(*) from public.work_submissions where staff_id = (select tid from t)) <> 8 then raise exception 'กรรมการ PA ต้องอ่านงานของครูได้ ได้ %', (select count(*) from public.work_submissions where staff_id = (select tid from t)); end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ declare s jsonb; begin
  perform public.staff_evidence((select tid from t), '2025-10-01', '2026-09-30');
  if (select count(*) from public.work_submissions where staff_id = (select tid from t)) = 0 then raise exception 'ผู้นิเทศต้องอ่านงานของครูได้'; end if;
  s := public.sup_work_evidence((select id from public.supervision_bookings where status = 'confirmed'));
  if s #>> '{plan,title}' <> 'แผนที่ 1' then raise exception 'แผนที่ผูกไว้ต้องเป็น แผนที่ 1 ได้ %', s->'plan'; end if;
  if jsonb_array_length(s->'items') <> 4 then raise exception 'งานภาค 2/2568 (แผน/หลังสอน/สื่อ ไม่นับร่าง) = 4 ได้ %', jsonb_array_length(s->'items'); end if;
end $$;

-- ผู้นิเทศรายการรออนุมัติ · กรรมการอัตราจ้างรอบร่าง · ครูอื่น: ไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b3');
do $$ begin
  if (select count(*) from public.work_submissions where staff_id = (select tid from t)) <> 0 then raise exception 'ผู้นิเทศรายการรออนุมัติต้องอ่านไม่ได้'; end if;
  perform public.staff_evidence((select tid from t), '2025-10-01', '2026-09-30');
  raise exception 'ผู้นิเทศรายการรออนุมัติต้องเรียกไม่ได้';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.sup_work_evidence((select id from public.supervision_bookings where status = 'confirmed'));
  raise exception 'คนที่ไม่เกี่ยวกับรายการนิเทศต้องเรียก sup_work_evidence ไม่ได้';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b4');
do $$ begin
  if (select count(*) from public.work_submissions where staff_id = (select tid from t)) <> 0 then raise exception 'กรรมการอัตราจ้างรอบร่างต้องอ่านไม่ได้'; end if;
  perform public.staff_evidence((select tid from t), '2025-10-01', '2026-09-30');
  raise exception 'กรรมการอัตราจ้างรอบร่างต้องเรียกไม่ได้';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
do $$ begin
  if (select count(*) from public.work_submissions where staff_id = (select tid from t)) <> 0 then raise exception 'ครูอื่นต้องอ่านงานไม่ได้'; end if;
  if (select count(*) from public.work_files where staff_id = (select tid from t)) <> 0 then raise exception 'ครูอื่นต้องอ่านไฟล์ไม่ได้'; end if;
  perform public.staff_evidence((select tid from t), '2025-10-01', '2026-09-30');
  raise exception 'ครูอื่นต้องเรียกไม่ได้';
exception when insufficient_privilege then null; end $$;

-- เปิดรอบอัตราจ้าง → กรรมการเห็น · ct_evidence ยังคืนรูปแบบเดิม
select pg_temp.as_root();
update public.ct_rounds set status = 'open';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b4');
do $$ declare e jsonb := public.ct_evidence((select id from public.ct_rounds), (select tid from t)); begin
  if not (e ? 'plans' and e ? 'training_hours' and e ? 'plc_hours' and e ? 'achievements' and e ? 'supervision' and e ? 'worklogs') then
    raise exception 'ct_evidence ต้องมีคีย์เดิมครบ ได้ %', e; end if;
  if (e #>> '{plans,submitted}')::int <> 3 or (e->>'training_hours')::numeric <> 6 then raise exception 'ct_evidence plans=3 (แผน 2 + หลังสอน 1) training=6 ได้ %', e; end if;
  perform public.staff_evidence((select tid from t), '2025-10-01', '2026-09-30');
end $$;
