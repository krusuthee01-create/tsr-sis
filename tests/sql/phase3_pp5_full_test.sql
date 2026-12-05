-- ทดสอบนำเข้า ปพ.5 ส่วนเพิ่ม: คะแนนรายหน่วย เวลาเรียน น้ำหนัก ครูประจำวิชา (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1
\i supabase/migrations/0019_pp5_full.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000b', 'homeroom@example.com', '{"full_name":"สมใจ รักเรียน"}'),
  ('00000000-0000-0000-0000-00000000000c', 'thai@example.com', '{"full_name":"ภาษา ไทยดี"}'),
  ('00000000-0000-0000-0000-00000000000d', 'academic@example.com', '{"full_name":"วิชาการ ใจดี"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'คาดว่าจะ error แต่ไม่ error: %', p_sql;
exception when others then if sqlerrm not like p_like then raise exception 'error ไม่ตรง: % (ได้ %)', p_like, sqlerrm; end if; end $$;

update public.staff set approved = true;
update public.staff set roles = '{academic}' where email = 'academic@example.com';
insert into public.academic_years (year) values (2569);
update public.school_settings set current_year = 2569;
insert into public.terms (year, term, start_date, end_date) values (2569, 1, '2026-05-16', '2026-10-10'), (2569, 2, '2026-11-01', '2027-03-31');
insert into public.classrooms (year, grade, room) values (2569, 'ป.1', 1);
insert into public.students (id, citizen_id, prefix, first_name, last_name, gender, birth_date) values
  ('80000000-0000-0000-0000-000000000001', '8000000000001', 'เด็กชาย', 'ก', 'ทดสอบ', 'ช', '2019-06-01'),
  ('80000000-0000-0000-0000-000000000002', '8000000000002', 'เด็กหญิง', 'ข', 'ทดสอบ', 'ญ', '2019-07-01');
insert into public.enrollments (student_id, year, classroom_id, number)
select s.id, 2569, c.id, row_number() over (order by s.citizen_id) from public.students s, public.classrooms c;
insert into public.homeroom_assignments (classroom_id, staff_id, kind)
select c.id, s.id, 'homeroom' from public.classrooms c, public.staff s where s.email = 'homeroom@example.com';
-- วันที่ระบบมีแล้ว (จากระบบเช็กชื่อเดิม): ต้องไม่ถูกเขียนทับ
insert into public.attendance_daily (student_id, date, classroom_id, status)
select '80000000-0000-0000-0000-000000000001', '2026-06-22', id, 1 from public.classrooms;
insert into public.measurement_rounds (year, name, start_date, end_date) values (2569, 'ก.ย. 2569', '2026-09-01', '2026-09-30');
insert into public.measurements (student_id, round_id, classroom_id, measured_on, weight, height)
select '80000000-0000-0000-0000-000000000001', r.id, c.id, '2026-09-05', 20, 117 from public.measurement_rounds r, public.classrooms c;

do $$ begin
  assert public.term_of(2569, '2026-06-01') = 1 and public.term_of(2569, '2026-12-01') = 2;
  assert public.term_of(2569, '2026-10-20') = 1, 'ช่วงปิดภาค ต.ค. นับเป็นภาค 1 ตามเดือน';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$
declare r jsonb; c integer := (select id from public.classrooms);
begin
  -- 1) เกรด + คะแนนรายหน่วย + หัวคอลัมน์
  r := public.import_pp5(c, 1::smallint, 'ป1-1.xlsb',
    '[{"code":"ท11101","name":"ภาษาไทย","hours":200,"area":"ภาษาไทย","grade":"ป.1"}]',
    '[{"citizen_id":"8000000000001","number":1,"results":[{"code":"ท11101","term":1,"mid":30,"final":12,"total":42,"percent":84,"grade":"4","units":[4,3,null]}],"assessments":[]}]',
    false,
    '[{"code":"ท11101","term":1,"mid_ratio":35,"final_ratio":15,"items":[{"label":"หน่วยที่ 1","max":4},{"label":"หน่วยที่ 2","max":4},{"label":"หน่วยที่ 3","max":5}]}]');
  assert (r ->> 'unit_scores')::int = 2, r::text;
  assert (select unit_scores from public.grade_results) = array[4, 3, null]::numeric[];
  assert (select jsonb_array_length(items) || '/' || mid_ratio from public.grade_units) = '3/35.00';
  -- นำเข้าซ้ำ คะแนนรายหน่วยเปลี่ยน = นับว่าเปลี่ยน
  r := public.import_pp5(c, 1::smallint, 'ป1-1.xlsb', '[{"code":"ท11101","name":"ภาษาไทย","hours":200}]',
    '[{"citizen_id":"8000000000001","number":1,"results":[{"code":"ท11101","term":1,"mid":30,"final":12,"total":42,"percent":84,"grade":"4","units":[4,4,null]}],"assessments":[]}]', true);
  assert (r ->> 'changed')::int = 1, r::text;

  -- 2) เวลาเรียน: เติมเฉพาะวันที่ยังไม่มี + สรุปรายภาค
  r := public.import_pp5_attendance(c, '[{"citizen_id":"8000000000001","days":[["2026-05-18",0],["2026-05-19",2],["2026-06-22",4],["2026-06-23",0]]},
    {"citizen_id":"8000000000002","days":[["2026-05-18",3]]},{"citizen_id":"9999999999999","days":[["2026-05-18",0]]}]', true);
  assert (r ->> 'new_days')::int = 4 and (r ->> 'existing_days')::int = 1 and (r ->> 'unmatched')::int = 1, r::text;
  assert not exists (select 1 from public.attendance_daily where date = '2026-05-18'), 'dry run ต้องไม่บันทึก';
  r := public.import_pp5_attendance(c, '[{"citizen_id":"8000000000001","days":[["2026-05-18",0],["2026-05-19",2],["2026-06-22",4],["2026-06-23",0]]},
    {"citizen_id":"8000000000002","days":[["2026-05-18",3]]}]', false);
  assert (r ->> 'added')::int = 4, r::text;
  assert (select status from public.attendance_daily where date = '2026-06-22') = 1, 'ห้ามเขียนทับเช็กชื่อในระบบ';
  assert (select note from public.attendance_daily where date = '2026-05-18' and student_id = '80000000-0000-0000-0000-000000000001') = 'จาก ปพ.5';
  -- สรุปทางการใช้ตาม ปพ.5 (รวมวันที่ระบบมีอยู่แล้ว ตามค่าในไฟล์)
  assert (select school_days || '/' || present || '/' || sick || '/' || absent from public.pp5_attendance_terms
          where student_id = '80000000-0000-0000-0000-000000000001') = '4/2/1/1';

  -- 3) น้ำหนัก: รอบ ก.ย. มีในระบบแล้ว → ใช้ของระบบ, รอบ พ.ค. นำเข้าใหม่ + สร้างรอบ
  r := public.import_pp5_measurements(c, '[{"citizen_id":"8000000000001","date":"2026-05-16","w":18,"h":116},
    {"citizen_id":"8000000000001","date":"2026-09-16","w":19,"h":117},{"citizen_id":"8000000000002","date":"2026-05-16","w":17,"h":110}]', false);
  assert (r ->> 'new')::int = 2 and (r ->> 'kept')::int = 1 and (r ->> 'added')::int = 2, r::text;
  assert (select weight from public.measurements m join public.measurement_rounds rd on rd.id = m.round_id
          where rd.name = 'ก.ย. 2569' and m.student_id = '80000000-0000-0000-0000-000000000001') = 20, 'รอบที่มีแล้วต้องเป็นค่าเดิม';
  assert exists (select 1 from public.measurement_rounds where name = 'พ.ค. 2569');

  -- 4) ครูที่ปรึกษามอบหมายการสอนไม่ได้
  perform pg_temp.expect_error(format('select public.assign_pp5_teachers(%s, 1::smallint, ''[]'')', c), 'มอบหมายการสอนได้เฉพาะ%');
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
do $$
declare c integer := (select id from public.classrooms);
begin
  assert public.assign_pp5_teachers(c, 1::smallint, jsonb_build_array(jsonb_build_object('code', 'ท11101', 'staff_id',
    (select id from public.staff where email = 'thai@example.com')))) = 1;
  perform pg_temp.expect_error(format('select public.assign_pp5_teachers(%s, 3::smallint, ''[]'')', c), '%');
  perform pg_temp.expect_error(format('select public.assign_pp5_teachers(%s, 1::smallint, ''[{"code":"ค99999","staff_id":"%s"}]'')', c,
    (select id from public.staff where email = 'thai@example.com')), 'ยังไม่มีรายวิชาในระบบ%');
end $$;
-- ครูประจำวิชาที่ได้รับมอบหมาย เห็นคะแนนรายหน่วยของวิชาตัวเอง
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  assert (select count(*) from public.grade_units) = 1 and (select count(*) from public.grade_results) = 1;
end $$;
