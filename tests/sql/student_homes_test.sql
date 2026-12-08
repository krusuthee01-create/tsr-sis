-- ทดสอบแผนที่ปักหมุดบ้านนักเรียน (ข้อมูลสมมติทั้งหมด)
\set ON_ERROR_STOP 1
-- ไฟล์ต้องรันซ้ำได้
\i supabase/migrations/0033_student_homes.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@example.com', '{"full_name":"วิไล ใจงาม"}'),
  ('00000000-0000-0000-0000-00000000000b', 'homeroom@example.com', '{"full_name":"สมใจ รักเรียน"}'),
  ('00000000-0000-0000-0000-00000000000c', 'subject@example.com', '{"full_name":"มานะ สอนดี"}'),
  ('00000000-0000-0000-0000-00000000000d', 'guidance@example.com', '{"full_name":"แนะแนว ช่วยเหลือ"}'),
  ('00000000-0000-0000-0000-00000000000e', 'exec@example.com', '{"full_name":"ผู้บริหาร ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.as_super() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', false); perform set_config('request.jwt.claim.sub', '', false); end $$;
create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'คาดว่าจะ error แต่ไม่ error: %', p_sql;
exception when others then if sqlerrm not like p_like then raise exception 'error ไม่ตรง: % (ได้ %)', p_like, sqlerrm; end if; end $$;

update public.staff set approved = true;
update public.staff set roles = '{admin}' where email = 'admin@example.com';
update public.staff set roles = '{guidance}' where email = 'guidance@example.com';
update public.staff set roles = '{executive}' where email = 'exec@example.com';
insert into public.academic_years (year) values (2569);
update public.school_settings set current_year = 2569;
insert into public.classrooms (year, grade, room) values (2569, 'ป.4', 1), (2569, 'ป.4', 2);
insert into public.students (id, citizen_id, prefix, first_name, last_name, gender, birth_date) values
  ('20000000-0000-0000-0000-000000000001', '2000000000001', 'เด็กชาย', 'ก', 'ทดสอบ', 'ช', '2016-05-01'),
  ('20000000-0000-0000-0000-000000000002', '2000000000002', 'เด็กหญิง', 'ข', 'ทดสอบ', 'ญ', '2016-06-01'),
  ('20000000-0000-0000-0000-000000000003', '2000000000003', 'เด็กชาย', 'ค', 'ทดสอบ', 'ช', '2016-07-01'),
  ('20000000-0000-0000-0000-000000000004', '2000000000004', 'เด็กหญิง', 'ง', 'ห้องสอง', 'ญ', '2016-08-01');
insert into public.enrollments (student_id, year, classroom_id, number)
select s.id, 2569, c.id, row_number() over (order by s.citizen_id)
from public.students s join public.classrooms c on c.room = case when s.last_name = 'ห้องสอง' then 2 else 1 end;
insert into public.homeroom_assignments (classroom_id, staff_id, kind)
select c.id, s.id, 'homeroom' from public.classrooms c, public.staff s where c.room = 1 and s.email = 'homeroom@example.com';

create function pg_temp.room(r int) returns int language sql as $$ select id from public.classrooms where room = r $$;

-- ครูที่ปรึกษา: ปัก ย้าย หมุดห้องตนเอง
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (public.home_set('20000000-0000-0000-0000-000000000001', 15.123456789, 104.1, 8.44, 'gps', ' บ้านหลังที่ 2 ') ->> 'action') = 'set';
  assert (public.home_set('20000000-0000-0000-0000-000000000001', 15.2, 104.2, null, 'map') ->> 'action') = 'move';
  assert (select latitude from public.student_homes) = 15.200000;
  assert (select source from public.student_homes) = 'map' and (select note from public.student_homes) is null;
  perform public.home_set('20000000-0000-0000-0000-000000000002', 15.3, 104.3, 12, 'gps');
  assert (select count(*) from public.student_home_history) = 3, 'ประวัติต้องเพิ่มทุกครั้ง';
  assert (select array_agg(action order by id) from public.student_home_history) = array['set','move','set'];
  assert public.home_remove('20000000-0000-0000-0000-000000000002');
  assert not public.home_remove('20000000-0000-0000-0000-000000000002'), 'ลบซ้ำต้องคืน false';
  assert (select count(*) from public.student_homes) = 1;
  assert exists (select 1 from public.students where id = '20000000-0000-0000-0000-000000000002'), 'ลบหมุดต้องไม่ลบนักเรียน';
  assert (select count(*) from public.student_home_history where action = 'remove') = 1;
end $$;
-- ห้องอื่นไม่ได้ · พิกัดผิดถูกปฏิเสธ · เขียนตารางตรงไม่ได้
select pg_temp.expect_error($$select public.home_set('20000000-0000-0000-0000-000000000004', 15.1, 104.1)$$, '%ไม่มีสิทธิ์%');
select pg_temp.expect_error($$select public.home_set('20000000-0000-0000-0000-000000000001', 104.1, 15.1)$$, '%นอกประเทศไทย%');
select pg_temp.expect_error($$select public.home_set('20000000-0000-0000-0000-000000000001', null, 104.1)$$, '%ให้ครบ%');
select pg_temp.expect_error($$select public.home_set('20000000-0000-0000-0000-000000000001', 15.1, 104.1, null, 'guess')$$, '%วิธีได้พิกัด%');
select pg_temp.expect_error($$select public.home_set('20000000-0000-0000-0000-000000000001', 15.1, 104.1, null, 'map', repeat('ก', 201))$$, '%200%');
select pg_temp.expect_error($$insert into public.student_homes (student_id, latitude, longitude, source) values ('20000000-0000-0000-0000-000000000003', 15, 104, 'map')$$, '%permission denied%');
select pg_temp.expect_error($$select public.home_remove('20000000-0000-0000-0000-000000000004')$$, '%ไม่มีสิทธิ์%');
select pg_temp.expect_error($$select public.school_location_set(15.1, 104.1)$$, '%เฉพาะผู้ดูแลระบบ%');

-- audit ไม่มีพิกัด
select pg_temp.as_super();
do $$ begin
  assert (select count(*) from public.audit_log where table_name = 'student_homes') = 4;
  assert not exists (select 1 from public.audit_log where table_name = 'student_homes'
    and (coalesce(note, '') ~ '1[05]\.' or old_data is not null or new_data is not null)), 'audit ต้องไม่เก็บพิกัด';
end $$;

-- สถานะ: นักเรียน 1 เยี่ยมแล้ว · 2 เยี่ยมแล้วแต่พบความเสี่ยง · 3 รอเยี่ยม แต่มีการช่วยเหลือกำลังดำเนินการ
insert into public.home_visits (student_id, year, classroom_id, visit_date, safety_risk) values
  ('20000000-0000-0000-0000-000000000001', 2569, pg_temp.room(1), public.today_th() - 3, true),
  ('20000000-0000-0000-0000-000000000001', 2569, pg_temp.room(1), public.today_th(), false),
  ('20000000-0000-0000-0000-000000000002', 2569, pg_temp.room(1), public.today_th(), true);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare m record; s record;
begin
  select * into m from public.home_map(array[pg_temp.room(1)]) where student_id = '20000000-0000-0000-0000-000000000001';
  assert m.status = 'visited' and m.last_visit = public.today_th() and m.latitude = 15.2 and m.can_edit and m.number = 1, m::text;
  assert (select status from public.home_map(array[pg_temp.room(1)]) where student_id = '20000000-0000-0000-0000-000000000002') = 'follow';
  assert (select status from public.home_map(array[pg_temp.room(1)]) where student_id = '20000000-0000-0000-0000-000000000003') = 'pending';
  -- ห้องที่ไม่มีสิทธิ์ถูกข้ามเงียบ ๆ
  assert (select count(*) from public.home_map(array[pg_temp.room(1), pg_temp.room(2)])) = 3;
  insert into public.interventions (student_id, year, classroom_id, action_date, domain, activity, status)
  values ('20000000-0000-0000-0000-000000000003', 2569, pg_temp.room(1), public.today_th(), 'safety', 'ติดตามความปลอดภัย', 'ongoing');
  assert (select status from public.home_map(array[pg_temp.room(1)]) where student_id = '20000000-0000-0000-0000-000000000003') = 'follow';
  select * into s from public.home_summary(array[pg_temp.room(1)]);
  assert (s.students, s.pinned, s.unpinned, s.visited, s.pending, s.follow, s.visited_percent)
    = (3, 1, 2, 2, 0, 2, 66.7::numeric), s::text;
  assert (select count(*) from public.student_homes) = 1;
end $$;

-- ครูประจำวิชา: ไม่เห็นพิกัด แผนที่ว่าง เขียนไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  assert (select count(*) from public.student_homes) = 0, 'ครูประจำวิชาต้องไม่เห็นพิกัดบ้าน';
  assert (select count(*) from public.student_home_history) = 0;
  assert (select count(*) from public.home_map(array[pg_temp.room(1), pg_temp.room(2)])) = 0;
  assert (select count(*) from public.home_summary(array[pg_temp.room(1)])) = 0;
end $$;
select pg_temp.expect_error($$select public.home_set('20000000-0000-0000-0000-000000000001', 15.1, 104.1)$$, '%ไม่มีสิทธิ์%');

-- ผู้บริหาร: อ่านได้ทุกห้อง เขียนไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin
  assert (select count(*) from public.student_homes) = 1;
  assert (select count(*) from public.home_map(array[pg_temp.room(1), pg_temp.room(2)])) = 4;
  assert not (select bool_or(can_edit) from public.home_map(array[pg_temp.room(1), pg_temp.room(2)]));
end $$;
select pg_temp.expect_error($$select public.home_set('20000000-0000-0000-0000-000000000004', 15.1, 104.1)$$, '%ไม่มีสิทธิ์%');

-- งานแนะแนว: เขียนได้ทุกห้อง แต่ตั้งตำแหน่งโรงเรียนไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$ begin
  perform public.home_set('20000000-0000-0000-0000-000000000004', 15.4, 104.4, null, 'manual');
  assert (select count(*) from public.home_summary(array[pg_temp.room(1), pg_temp.room(2)])) = 2;
end $$;
select pg_temp.expect_error($$select public.school_location_set(15.1, 104.1)$$, '%เฉพาะผู้ดูแลระบบ%');

-- ผู้ดูแลระบบ: ตั้งตำแหน่งโรงเรียน
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  perform public.school_location_set(14.9876543, 103.1, 5, 'gps');
  assert (select (school_lat, school_lng, school_loc_source) from public.school_settings) = (14.987654::numeric, 103.1::numeric, 'gps'::text);
  assert (select school_loc_updated_at is not null from public.school_settings);
end $$;
select pg_temp.expect_error($$select public.school_location_set(1, 1)$$, '%นอกประเทศไทย%');
select pg_temp.expect_error($$select public.school_location_set(15, 104, null, 'visit')$$, '%วิธีได้พิกัด%');

-- ผู้ไม่ได้เข้าสู่ระบบเรียกไม่ได้
select pg_temp.as_super();
do $$ begin
  assert not has_function_privilege('anon', 'public.home_map(integer[])', 'execute');
  assert not has_function_privilege('anon', 'public.home_set(uuid, numeric, numeric, numeric, text, text)', 'execute');
  assert not has_table_privilege('anon', 'public.student_homes', 'select');
end $$;
