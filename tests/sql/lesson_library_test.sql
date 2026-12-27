-- ทดสอบคลังแผน/บันทึกหลังสอน + แดชบอร์ดสาธารณะ (ข้อมูลสมมติ)
-- แดชบอร์ด (anon) ได้เฉพาะตัวเลขรวม · คลัง (บุคลากร) เห็นงานที่อนุมัติแล้วของทุกคน และเปิดไฟล์ได้
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'teach2@example.com', '{"full_name":"ครูสอง ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;
update public.staff set approved = true;
create temp table ids as select pg_temp.sid('teach1@example.com') t1, pg_temp.sid('teach2@example.com') t2;

-- งานของครูหนึ่ง: แผนอนุมัติ 1 (ภาษาไทย ป.1), บันทึกอนุมัติ 1, แผนร่าง 1, วิจัยอนุมัติ 1 · ครูสอง: แผนอนุมัติ 1 (ไม่ระบุกลุ่มสาระ/ชั้น)
insert into public.work_submissions (id, kind, staff_id, year, term, learning_area, title, grade_label, status) values
  ('10000000-0000-0000-0000-000000000001', 'lesson_plan', (select t1 from ids), 2569, 1, 'ภาษาไทย', 'แผนลับหนึ่ง', 'ป.1', 'approved'),
  ('10000000-0000-0000-0000-000000000002', 'post_teaching', (select t1 from ids), 2569, 1, 'ภาษาไทย', 'บันทึกลับสอง', 'ป.1', 'approved'),
  ('10000000-0000-0000-0000-000000000003', 'lesson_plan', (select t1 from ids), 2569, 1, 'ภาษาไทย', 'แผนร่างสาม', 'ป.1', 'draft'),
  ('10000000-0000-0000-0000-000000000005', 'lesson_plan', (select t2 from ids), 2569, 2, null, 'แผนลับห้า', null, 'approved');
insert into public.work_submissions (id, kind, staff_id, year, term, learning_area, title, status, abstract)
  values ('10000000-0000-0000-0000-000000000004', 'research', (select t1 from ids), 2569, 1, 'ภาษาไทย', 'วิจัยลับสี่', 'approved', 'บทคัดย่อ');
insert into public.work_files (submission_id, staff_id, external_url, name)
  select id, staff_id, 'https://drive.google.com/file/d/x' || right(id::text, 1), 'ไฟล์' || right(id::text, 1) || '.pdf'
  from public.work_submissions;

-- ผู้ไม่เข้าสู่ระบบ: ได้ตัวเลขรวม ไม่มีชื่อครู ชื่อแผน หรือลิงก์ไฟล์
set role anon;
do $$ declare s jsonb := public.lesson_stats(); begin
  assert (s ->> 'year')::int = 2569, 'ปีล่าสุดที่มีข้อมูล';
  assert s ->> 'term' is null, 'ไม่ระบุภาค = ทั้งปี';
  assert (s ->> 'plan')::int = 2, 'นับแผนที่อนุมัติแล้วเท่านั้น: ' || (s ->> 'plan');
  assert (s ->> 'rec')::int = 1, 'นับบันทึกที่อนุมัติแล้ว';
  assert (s ->> 'teachers')::int = 2, 'ครูที่ร่วมส่ง';
  assert (select sum((a ->> 'plan')::int) from jsonb_array_elements(s -> 'areas') a) = 2, 'ผลรวมกลุ่มสาระเท่ายอดรวม';
  assert (select sum((g ->> 'plan')::int) from jsonb_array_elements(s -> 'grades') g) = 2, 'ผลรวมระดับชั้นเท่ายอดรวม';
  assert exists (select 1 from jsonb_array_elements(s -> 'areas') a where a ->> 'name' = 'ไม่ระบุ'), 'งานไม่มีกลุ่มสาระ = ไม่ระบุ';
  assert jsonb_array_length(s -> 'periods') = 2, 'ช่วงเวลาที่มีข้อมูล 2569/1 และ 2569/2';
  assert s::text !~ '(example\.com|ลับ|ร่าง|drive\.google|ครูหนึ่ง|ครูสอง)', 'ห้ามมีข้อมูลรายคน/ชื่อแผน/ไฟล์: ' || s::text;
end $$;
do $$ declare s jsonb := public.lesson_stats(2569, 1); begin
  assert (s ->> 'plan')::int = 1 and (s ->> 'rec')::int = 1 and (s ->> 'teachers')::int = 1, 'กรองภาคเรียน 1';
end $$;
do $$ declare s jsonb := public.lesson_stats(2560, null); begin
  assert (s ->> 'plan')::int = 0 and jsonb_array_length(s -> 'areas') = 0, 'ปีที่ไม่มีข้อมูลเป็น 0';
end $$;
do $$ begin
  perform public.lesson_stats(2569, 3);
  raise exception 'ภาคเรียนต้องเป็น 1 หรือ 2';
exception when invalid_parameter_value then null; end $$;
do $$ begin
  perform public.lesson_library();
  raise exception 'ผู้ไม่เข้าสู่ระบบต้องเรียกคลังไม่ได้';
exception when insufficient_privilege then null; end $$;
reset role;

-- ครูสอง: เห็นงานที่อนุมัติแล้วของครูหนึ่ง (แผน+บันทึก) ไม่เห็นงานร่างและงานวิจัย · เปิดไฟล์ของงานอนุมัติได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ declare l jsonb := public.lesson_library(2569, null); begin
  assert jsonb_array_length(l) = 3, 'งานอนุมัติแล้ว 3 รายการ: ' || jsonb_array_length(l);
  assert l::text !~ '(แผนร่างสาม|วิจัยลับสี่)', 'ไม่เห็นงานร่าง/งานประเภทอื่น';
  assert (select count(*) from jsonb_array_elements(l) x where x ->> 'title' = 'แผนลับหนึ่ง' and x ->> 'staff_name' like 'ครูหนึ่ง%'
          and jsonb_array_length(x -> 'files') = 1) = 1, 'มีชื่อครูและไฟล์';
  assert l::text !~ '"review"', 'ไม่คืนคำติชมของผู้ตรวจ';
end $$;
do $$ begin
  assert (select count(*) from public.work_files where submission_id = '10000000-0000-0000-0000-000000000001') = 1, 'เปิดไฟล์แผนที่อนุมัติแล้วของเพื่อนได้';
  assert (select count(*) from public.work_files where submission_id = '10000000-0000-0000-0000-000000000003') = 0, 'ไฟล์งานร่างของเพื่อนต้องไม่เห็น';
  assert (select count(*) from public.work_files where submission_id = '10000000-0000-0000-0000-000000000004') = 0, 'ไฟล์งานวิจัยไม่เปิดเพิ่ม';
  assert (select count(*) from public.work_submissions where id = '10000000-0000-0000-0000-000000000003') = 0, 'ตารางงานยังเห็นเฉพาะของตน';
end $$;
reset role;

-- งานถูกส่งคืนหลังเคยอนุมัติ: ไม่อยู่ในคลังและเปิดไฟล์ไม่ได้อีก
update public.work_submissions set status = 'returned' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ begin
  assert jsonb_array_length(public.lesson_library(2569, null)) = 2, 'งานที่ส่งคืนหายจากคลัง';
  assert (select count(*) from public.work_files where submission_id = '10000000-0000-0000-0000-000000000001') = 0, 'งานที่ส่งคืนเปิดไฟล์ไม่ได้';
end $$;
reset role;
