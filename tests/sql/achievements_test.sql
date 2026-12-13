-- ทดสอบระบบผลงาน: สิทธิ์บันทึก/มองเห็น/แก้ไข การตรวจสอบ ค้นหานักเรียน (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'director@example.com', '{"full_name":"ผู้อำนวยการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e1', 'checker@example.com', '{"full_name":"ผู้ตรวจ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'teach2@example.com', '{"full_name":"ครูสอง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'teach3@example.com', '{"full_name":"ครูสาม ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.as_admin() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', false); perform set_config('request.jwt.claim.sub', '', false); end $$;
create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'คาดว่าจะ error แต่ไม่ error: %', p_sql;
exception when others then if sqlerrm not like p_like then raise exception 'error ไม่ตรง: % (ได้ %)', p_like, sqlerrm; end if; end $$;
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;
update public.staff set approved = true;
update public.staff set saraban_role = 'director' where email = 'director@example.com';
update public.staff set roles = array['achievement'] where email = 'checker@example.com';

-- นักเรียนสมมติ 2 คน ในห้อง ป.6/1
insert into public.academic_years (year) values (2569) on conflict do nothing;
insert into public.classrooms (year, grade, room) values (2569, 'ป.6', 1);
insert into public.students (id, citizen_id, prefix, first_name, last_name, status) values
  ('00000000-0000-0000-0000-00000000aa01', 'G0000000001', 'ด.ช.', 'สมมติ', 'ทดสอบหนึ่ง', 'studying'),
  ('00000000-0000-0000-0000-00000000aa02', 'G0000000002', 'ด.ญ.', 'จำลอง', 'ทดสอบสอง', 'studying');
insert into public.enrollments (student_id, year, classroom_id, number)
select s.id, 2569, (select id from public.classrooms where year = 2569 and grade = 'ป.6' and room = 1), row_number() over ()
from public.students s where s.citizen_id like 'G000000000%';

-- ครูหนึ่งบันทึกผลงานนักเรียน · ผู้บันทึกเป็นตนเอง · ปี/ภาค/ปีงบจากวันที่ · ยืนยันเองไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.achievements (category, level, result, title, award_date, year, term, created_by, status, reviewed_by, for_school)
values ('competition', 'province', 'gold', 'แข่งขันคัดลายมือ', date '2026-11-20', 2500, 2,
  pg_temp.sid('director@example.com'), 'verified', pg_temp.sid('director@example.com'), true);
do $$ declare r public.achievements; begin
  select * into r from public.achievements where title = 'แข่งขันคัดลายมือ';
  assert r.created_by = pg_temp.sid('teach1@example.com'), 'ผู้บันทึก = ผู้ใช้ปัจจุบัน';
  assert r.year = 2569 and r.term = 2, 'ปี/ภาคจากวันที่';
  assert r.fiscal_year = 2570, 'ปีงบประมาณ (พ.ย. = ปีงบถัดไป)';
  assert r.status = 'submitted' and r.reviewed_by is null, 'ยืนยันเองไม่ได้';
end $$;
insert into public.achievement_people (achievement_id, seq, kind, student_id, name, class_label, role)
select id, 1, 'student', '00000000-0000-0000-0000-00000000aa01', 'ด.ช.สมมติ ทดสอบหนึ่ง', 'ป.6/1', 'awardee' from public.achievements;
insert into public.achievement_people (achievement_id, seq, kind, staff_id, name, role)
select id, 2, 'staff', pg_temp.sid('teach2@example.com'), 'ครูสอง ทดสอบ', 'coach' from public.achievements;
select pg_temp.expect_error($q$insert into public.achievement_people (achievement_id, seq, kind, staff_id, name) select id, 3, 'student', public.my_staff_id(), 'x' from public.achievements$q$, '%check%');
select pg_temp.expect_error($q$insert into public.achievements (category, title, award_date, year, term) values ('party', 'x', current_date, 2569, 1)$q$, '%category%');
select pg_temp.expect_error($q$insert into public.achievements (category, title, award_date, year, term, legacy_id) values ('honor', 'x', current_date, 2569, 1, 'L1')$q$, '%row-level security%');
select pg_temp.expect_error($q$insert into public.achievements (category, title, award_date, year, term) values ('honor', 'x', date '1980-01-01', 2569, 1)$q$, '%วันที่%');
do $$ declare v uuid; begin
  insert into public.achievements (category, title, award_date, year, term) values ('honor', 'returning', current_date, 2569, 1) returning id into v;
  assert v is not null, 'insert returning ได้รหัส';
  delete from public.achievements where id = v;
end $$;

-- ค้นหานักเรียน: ได้เฉพาะชื่อ/ชั้น · คำค้นสั้นเกินไม่คืนผล
do $$ begin
  assert (select count(*) from public.achievement_student_search('สมมติ')) = 1, 'ค้นชื่อเจอ';
  assert (select class_label from public.achievement_student_search('สมมติ')) = 'ป.6/1', 'ชั้นเรียน';
  assert (select count(*) from public.achievement_student_search('ส')) = 0, 'คำค้นสั้นไม่คืนผล';
end $$;

-- การมองเห็นก่อนยืนยัน: ครูสอง (ถูกผูก) เห็น แต่แก้ไม่ได้ · ครูสามไม่เห็น
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ begin assert (select count(*) from public.achievements) = 1, 'ผู้ถูกผูกเห็น';
  assert (select count(*) from public.achievement_people) = 2, 'ผู้ถูกผูกเห็นรายชื่อ'; end $$;
update public.achievements set title = 'แก้โดยผู้ถูกผูก';
do $$ begin assert (select title from public.achievements) = 'แข่งขันคัดลายมือ', 'ผู้ถูกผูกแก้ไม่ได้'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
do $$ begin assert (select count(*) from public.achievements) = 0, 'ครูอื่นไม่เห็นผลงานที่ยังไม่ยืนยัน'; end $$;
select pg_temp.expect_error($q$select public.achievement_review((select id from public.achievements limit 1), 'verify')$q$, '%ตรวจสอบได้เฉพาะ%');

-- ผู้ตรวจสอบ: ส่งคืนต้องมีเหตุผล → ผู้บันทึกแก้แล้วกลับเป็นรอตรวจ → ยืนยัน
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$ begin assert (select count(*) from public.achievements) = 1, 'ผู้ตรวจเห็นทั้งหมด'; end $$;
select pg_temp.expect_error($q$select public.achievement_review((select id from public.achievements limit 1), 'reject')$q$, '%เหตุผล%');
select public.achievement_review((select id from public.achievements limit 1), 'reject', 'แนบเกียรติบัตรไม่ชัด');
do $$ begin assert (select status from public.achievements) = 'rejected', 'ส่งคืนแล้ว';
  assert (select review_note from public.achievements) = 'แนบเกียรติบัตรไม่ชัด', 'เก็บเหตุผล'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update public.achievements set description = 'แนบไฟล์ใหม่';
do $$ begin assert (select status from public.achievements) = 'submitted', 'แก้แล้วกลับเป็นรอตรวจ';
  assert (select review_note from public.achievements) is null, 'ล้างเหตุผลเดิม'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select public.achievement_review((select id from public.achievements limit 1), 'verify');
do $$ begin assert (select status from public.achievements) = 'verified', 'ยืนยันแล้ว';
  assert (select reviewed_by from public.achievements) = pg_temp.sid('checker@example.com'), 'ผู้ยืนยัน'; end $$;

-- หลังยืนยัน: ผู้บันทึกแก้/ลบไม่ได้ · ครูทุกคนเห็น
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update public.achievements set title = 'แก้หลังยืนยัน';
delete from public.achievements;
do $$ begin assert (select title from public.achievements) = 'แข่งขันคัดลายมือ', 'แก้/ลบหลังยืนยันไม่ได้'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
do $$ begin assert (select count(*) from public.achievements) = 1, 'ครูทุกคนเห็นผลงานที่ยืนยันแล้ว';
  assert (select count(*) from public.achievement_people) = 2, 'เห็นรายชื่อผู้เกี่ยวข้อง'; end $$;

-- ผู้อำนวยการยกเลิกการยืนยันได้ · มีบันทึกประวัติ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.achievement_review((select id from public.achievements limit 1), 'reopen');
do $$ begin assert (select status from public.achievements) = 'submitted', 'ยกเลิกการยืนยัน'; end $$;
select pg_temp.as_admin();
do $$ begin assert (select count(*) from public.audit_log where table_name = 'achievements') = 3, 'บันทึกประวัติการตรวจ 3 ครั้ง'; end $$;

-- เผยแพร่: ปิดเผยแพร่แล้วล้างความยินยอมภาพ
update public.achievements set publish = false, photo_consent = true;
do $$ begin assert not (select photo_consent from public.achievements), 'ไม่เผยแพร่ = ไม่ใช้ภาพ'; end $$;

-- ผู้ไม่เข้าสู่ระบบเรียกฟังก์ชันไม่ได้
do $$ begin assert not has_function_privilege('anon', 'public.achievement_student_search(text)', 'execute'), 'anon ค้นนักเรียนไม่ได้';
  assert not has_function_privilege('anon', 'public.achievement_review(uuid, text, text)', 'execute'), 'anon ตรวจไม่ได้'; end $$;
