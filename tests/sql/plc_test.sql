-- ทดสอบบันทึก PLC: สิทธิ์บันทึก/มองเห็น/แก้ไข การรับรอง ชั่วโมงรายคน นำเข้าระบบเดิม (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'director@example.com', '{"full_name":"ผู้อำนวยการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'academic@example.com', '{"full_name":"วิชาการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'teach2@example.com', '{"full_name":"ครูสอง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'teach3@example.com', '{"full_name":"ครูสาม ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'คาดว่าจะ error แต่ไม่ error: %', p_sql;
exception when others then if sqlerrm not like p_like then raise exception 'error ไม่ตรง: % (ได้ %)', p_like, sqlerrm; end if; end $$;
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;
update public.staff set approved = true;
update public.staff set saraban_role = 'director' where email = 'director@example.com';
update public.work_groups set head_staff_id = pg_temp.sid('academic@example.com') where name = 'วิชาการ';

-- ครูหนึ่งบันทึก PLC · ผู้บันทึกเป็นตนเองแม้ส่งค่าอื่น · ปี/ภาคจากวันที่ · ชั่วโมงจากเวลา · สถานะรับรองส่งมาเองไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.plc_records (year, term, act_date, start_time, end_time, group_name, title, topic_type, issue, created_by, status, certified_by)
values (2500, 1, date '2026-06-15', '15:30', '17:00', 'PLC ภาษาไทย ป.1', 'นักเรียนอ่านสะกดคำไม่ได้', 'learning', 'อ่านไม่คล่อง',
  pg_temp.sid('director@example.com'), 'certified', pg_temp.sid('director@example.com'));
do $$ declare r public.plc_records; begin
  select * into r from public.plc_records where title = 'นักเรียนอ่านสะกดคำไม่ได้';
  assert r.created_by = pg_temp.sid('teach1@example.com'), 'ผู้บันทึก = ผู้ใช้ปัจจุบัน';
  assert r.year = 2569 and r.term = 1, 'ปี/ภาคจากวันที่';
  assert r.hours = 1.5, 'ชั่วโมงจากเวลา';
  assert r.status = 'submitted' and r.certified_by is null, 'รับรองเองไม่ได้';
end $$;
insert into public.plc_members (plc_id, seq, staff_id, name, role)
select id, 1, pg_temp.sid('teach1@example.com'), 'ครูหนึ่ง ทดสอบ', 'Model Teacher' from public.plc_records;
insert into public.plc_members (plc_id, seq, staff_id, name, role)
select id, 2, pg_temp.sid('teach2@example.com'), 'ครูสอง ทดสอบ', 'Buddy' from public.plc_records;
insert into public.plc_members (plc_id, seq, name, role) select id, 3, 'ศน.ภายนอก', 'Expert' from public.plc_records;
select pg_temp.expect_error($q$insert into public.plc_records (year, term, act_date, group_name, title, topic_type) values (2569, 1, current_date, 'x', 'y', 'party')$q$, '%topic_type%');
select pg_temp.expect_error($q$insert into public.plc_records (year, term, act_date, group_name, title, legacy_id) values (2569, 1, current_date, 'x', 'y', 'L1')$q$, '%row-level security%');
-- แอปใช้ insert ... returning (RLS อ่านต้องเห็นแถวใหม่ของผู้บันทึกเอง)
do $$ declare v uuid; begin
  insert into public.plc_records (act_date, group_name, title) values (date '2026-06-16', 'g', 'returning') returning id into v;
  assert v is not null, 'insert returning ได้รหัส';
  delete from public.plc_records where id = v;
end $$;

-- การมองเห็น: สมาชิก (ครูสอง) เห็น แต่แก้ไม่ได้ · ครูสามไม่เห็น
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ begin assert (select count(*) from public.plc_records) = 1, 'สมาชิกเห็นบันทึก';
  assert (select count(*) from public.plc_members) = 3, 'สมาชิกเห็นรายชื่อ'; end $$;
update public.plc_records set title = 'แก้โดยสมาชิก';
do $$ begin assert (select title from public.plc_records) <> 'แก้โดยสมาชิก', 'สมาชิกแก้ไม่ได้'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
do $$ begin assert (select count(*) from public.plc_records) = 0, 'ครูอื่นไม่เห็น';
  assert (select count(*) from public.plc_hours(2569)) = 0, 'ครูอื่นไม่เห็นชั่วโมงของคนอื่น'; end $$;
select pg_temp.expect_error($q$select public.plc_certify((select id from public.plc_records limit 1))$q$, '%รับรองได้เฉพาะ%');

-- ชั่วโมงรายคน: ครูสองเห็นเฉพาะของตนเอง
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ begin assert (select count(*) from public.plc_hours(2569)) = 1, 'เห็นเฉพาะของตนเอง';
  assert (select hours from public.plc_hours(2569)) = 1.5, 'ชั่วโมง 1.5'; end $$;

-- หัวหน้าฝ่ายวิชาการเห็นทั้งหมดและรับรองได้ · หลังรับรองผู้บันทึกแก้ไม่ได้ แต่สถานะไม่ถูกย้อนผ่าน update ตรง
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ begin assert (select count(*) from public.plc_records) = 1, 'วิชาการเห็นทั้งหมด';
  assert (select count(*) from public.plc_hours(2569)) = 2, 'วิชาการเห็นชั่วโมงทุกคน'; end $$;
select public.plc_certify((select id from public.plc_records limit 1));
do $$ begin assert (select status || ',' || (certified_by = pg_temp.sid('academic@example.com'))::text from public.plc_records) = 'certified,true', 'รับรองแล้ว'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update public.plc_records set title = 'แก้หลังรับรอง';
delete from public.plc_members where seq = 3;
do $$ begin assert (select title from public.plc_records) = 'นักเรียนอ่านสะกดคำไม่ได้', 'แก้หลังรับรองไม่ได้';
  assert (select count(*) from public.plc_members) = 3, 'ลบสมาชิกหลังรับรองไม่ได้'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
update public.plc_records set status = 'submitted', title = 'แก้โดยวิชาการ';
do $$ begin assert (select status from public.plc_records) = 'certified', 'สถานะเปลี่ยนได้ทาง plc_certify เท่านั้น';
  assert (select title from public.plc_records) = 'แก้โดยวิชาการ', 'ผู้ดูแลแก้ได้'; end $$;
select public.plc_certify((select id from public.plc_records limit 1), false);
do $$ begin assert (select status from public.plc_records) = 'submitted', 'ยกเลิกการรับรอง'; end $$;

-- นำเข้า: เฉพาะ ผอ./ผู้ดูแลระบบ · ผู้บันทึกตามข้อมูลเดิม · นำเข้าซ้ำปรับปรุง ไม่สร้างใหม่
select pg_temp.expect_error($q$select public.plc_import('[]')$q$, '%นำเข้าได้เฉพาะ%');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.plc_import(jsonb_build_array(jsonb_build_object('legacy_id', 'PLC-1-2569-0002', 'legacy_type', 'PLC-1',
  'created_by', pg_temp.sid('teach3@example.com'), 'act_date', '2026-06-08', 'start_time', '15:00', 'end_time', '16:00', 'hours', '1',
  'group_name', 'PLC ปฐมวัย', 'title', 'ทดสอบนำเข้า', 'topic_type', 'learning', 'cycle_step', 'problem', 'issue', 'ปัญหา',
  'photos', jsonb_build_array('https://drive.google.com/x', 'javascript:alert(1)'),
  'members', jsonb_build_array(jsonb_build_object('staff_id', pg_temp.sid('teach3@example.com'), 'name', 'ครูสาม ทดสอบ', 'role', 'Model Teacher'),
    jsonb_build_object('name', 'ชื่อที่จับคู่ไม่ได้', 'role', 'Buddy')))));
select public.plc_import(jsonb_build_array(jsonb_build_object('legacy_id', 'PLC-1-2569-0002', 'legacy_type', 'PLC-1',
  'created_by', pg_temp.sid('teach3@example.com'), 'act_date', '2026-06-08', 'group_name', 'PLC ปฐมวัย', 'title', 'ทดสอบนำเข้า (แก้)',
  'plan_check', jsonb_build_object('0', 'ครบถ้วน'),
  'members', jsonb_build_array(jsonb_build_object('staff_id', pg_temp.sid('teach3@example.com'), 'name', 'ครูสาม ทดสอบ', 'role', 'Model Teacher')))));
do $$ declare r public.plc_records; begin
  select * into r from public.plc_records where legacy_id = 'PLC-1-2569-0002';
  assert r.created_by = pg_temp.sid('teach3@example.com'), 'ผู้บันทึกตามข้อมูลเดิม';
  assert r.title = 'ทดสอบนำเข้า (แก้)', 'นำเข้าซ้ำปรับปรุง';
  assert r.plan_check ->> '0' = 'ครบถ้วน', 'นำเข้ารายการพิจารณาแผน';
  assert (select count(*) from public.plc_records where legacy_id is not null) = 1, 'ไม่สร้างซ้ำ';
  assert (select count(*) from public.plc_members where plc_id = r.id) = 1, 'สมาชิกแทนที่ทั้งชุด';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
do $$ begin assert (select count(*) from public.plc_records) = 1, 'ครูสามเห็นบันทึกนำเข้าของตน';
  assert (select photos from public.plc_records) = '{}'::text[], 'แก้ไขซ้ำล้างภาพ (ข้อมูลรอบสองไม่มีภาพ)'; end $$;

-- ผู้บันทึกลบบันทึกของตนเองได้ (ยังไม่รับรอง) · สมาชิกถูกลบตาม
delete from public.plc_records;
do $$ begin assert (select count(*) from public.plc_records) = 0, 'ลบได้'; end $$;
reset role;
do $$ begin assert (select count(*) from public.plc_members m join public.plc_records r on r.id = m.plc_id where r.legacy_id is not null) = 0, 'สมาชิกถูกลบตาม'; end $$;
