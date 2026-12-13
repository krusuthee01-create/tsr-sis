-- ทดสอบระบบแจ้งผลการเลื่อนเงินเดือน (ข้อมูลสมมติทั้งหมด)
-- ครูเห็นเฉพาะของตนเองเมื่อประกาศแล้ว · admin ทั่วไปไม่เห็น · ผู้ไม่เข้าสู่ระบบไม่เห็น · เขียนผ่านฟังก์ชันเท่านั้น
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'director@example.com', '{"full_name":"ผู้อำนวยการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'hr@example.com', '{"full_name":"งานบุคคล ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'admin@example.com', '{"full_name":"ผู้ดูแล ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'teach2@example.com', '{"full_name":"ครูสอง ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;
update public.staff set approved = true;
update public.staff set saraban_role = 'director' where email = 'director@example.com';
update public.staff set roles = array['salary'] where email = 'hr@example.com';
update public.staff set roles = array['admin', 'executive'] where email = 'admin@example.com';
update public.staff set academic_rank = 'ชำนาญการพิเศษ', position = 'ครู' where email like 'teach%';

-- ครูสร้างรอบไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  perform public.salary_save_round('{"fiscal_year":2569,"round":1}');
  raise exception 'ครูต้องสร้างรอบไม่ได้';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.salary_rounds (fiscal_year, round, effective_date) values (2569, 1, '2026-04-01');
  raise exception 'ต้องเขียนตารางตรงไม่ได้';
exception when insufficient_privilege then null; end $$;

-- งานบุคคลสร้างรอบและบันทึกผล
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
create temp table ids as select public.salary_save_round('{"fiscal_year":2569,"round":1}') as rid;
grant select on ids to authenticated, anon;
do $$ declare r public.salary_rounds; begin
  select * into r from public.salary_rounds;
  assert r.effective_date = date '2026-04-01', 'วันที่มีผลรอบ 1 = 1 เม.ย. (' || r.effective_date || ')';
  assert r.status = 'draft';
end $$;
-- ตัวเลขไม่สมดุล → ปฏิเสธ
do $$ begin
  perform public.salary_save_rows((select rid from ids), jsonb_build_array(jsonb_build_object(
    'staff_id', pg_temp.sid('teach1@example.com'), 'rank', 'คศ.3', 'old_salary', 50000, 'base_salary', 49330,
    'percent', 2.97, 'inc_amount', 1470, 'new_salary', 51000, 'result', 'ดีเด่น')));
  raise exception 'ตัวเลขไม่สมดุลต้องถูกปฏิเสธ';
exception when invalid_parameter_value then null; end $$;
select public.salary_save_rows((select rid from ids), jsonb_build_array(
  jsonb_build_object('staff_id', pg_temp.sid('teach1@example.com'), 'rank', 'คศ.3', 'old_salary', 50000, 'base_salary', 49330,
    'percent', 2.97, 'inc_amount', 1470, 'new_salary', 51470, 'result', 'ดีเด่น'),
  jsonb_build_object('staff_id', pg_temp.sid('teach2@example.com'), 'rank', 'คศ.3', 'old_salary', 58000, 'base_salary', 49330,
    'percent', 2.0, 'inc_amount', 990, 'new_salary', 58390, 'special_pay', 600, 'result', 'ดีมาก')));
do $$ declare n int; begin
  select count(*) into n from public.salary_results; assert n = 2, 'บันทึก 2 แถว';
  select count(*) into n from public.audit_log where table_name = 'salary' and (old_data is not null or new_data is not null);
  assert n = 0, 'ประวัติต้องไม่เก็บตัวเลข';
  select count(*) into n from public.audit_log where table_name = 'salary' and note ~ '[0-9]{4,}\.[0-9]|51470|58390';
  assert n = 0, 'ข้อความประวัติต้องไม่มีจำนวนเงิน';
end $$;

-- ยังไม่ประกาศ: ครูไม่เห็นทั้งรอบและผล
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ declare n int; begin
  select count(*) into n from public.salary_rounds; assert n = 0, 'ครูไม่เห็นรอบที่ยังไม่ประกาศ';
  select count(*) into n from public.salary_results; assert n = 0, 'ครูไม่เห็นผลที่ยังไม่ประกาศ';
end $$;
do $$ begin
  perform public.salary_ack((select rid from ids));
  raise exception 'รับทราบก่อนประกาศไม่ได้';
exception when no_data_found then null; end $$;

-- ประกาศผล (ผู้อำนวยการ)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.salary_publish((select rid from ids), true);

-- ครูหนึ่งเห็นเฉพาะของตนเอง
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ declare n int; v numeric; begin
  select count(*) into n from public.salary_results; assert n = 1, 'ครูเห็นเฉพาะของตนเอง (ได้ ' || n || ')';
  select new_salary into v from public.salary_results; assert v = 51470;
  select count(*) into n from public.salary_results where staff_id = pg_temp.sid('teach2@example.com');
  assert n = 0, 'ไม่เห็นของครูสอง';
  select count(*) into n from public.salary_acks; assert n = 0;
end $$;
select public.salary_ack((select rid from ids));
select public.salary_ack((select rid from ids)); -- กดซ้ำได้ ไม่ error
do $$ declare n int; begin
  select count(*) into n from public.salary_acks; assert n = 1, 'รับทราบแล้ว 1';
end $$;
do $$ begin
  insert into public.salary_acks (round_id, staff_id) values ((select rid from ids), pg_temp.sid('teach2@example.com'));
  raise exception 'รับทราบแทนผู้อื่นไม่ได้';
exception when insufficient_privilege then null; end $$;

-- ผู้ดูแลระบบทั่วไปไม่เห็นตัวเลขของใคร
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ declare n int; begin
  select count(*) into n from public.salary_results; assert n = 0, 'admin ทั่วไปไม่เห็นผล (ได้ ' || n || ')';
  select count(*) into n from public.salary_acks; assert n = 0, 'admin ทั่วไปไม่เห็นการรับทราบ';
end $$;

-- แก้ผลที่ประกาศแล้ว → การรับทราบของคนนั้นถูกล้าง
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select public.salary_save_rows((select rid from ids), jsonb_build_array(
  jsonb_build_object('staff_id', pg_temp.sid('teach1@example.com'), 'rank', 'คศ.3', 'old_salary', 50000, 'base_salary', 49330,
    'percent', 3.0, 'inc_amount', 1480, 'new_salary', 51480, 'result', 'ดีเด่น')));
do $$ declare n int; begin
  select count(*) into n from public.salary_acks; assert n = 0, 'แก้ผลแล้วต้องรับทราบใหม่';
end $$;
-- ลบรอบที่ประกาศแล้วไม่ได้
do $$ begin
  perform public.salary_delete_round((select rid from ids));
  raise exception 'ลบรอบที่ประกาศแล้วไม่ได้';
exception when invalid_parameter_value then null; end $$;

-- ผู้ไม่เข้าสู่ระบบ
select set_config('role', 'anon', false), set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform count(*) from public.salary_results;
  raise exception 'anon ต้องอ่านตารางไม่ได้';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.salary_ack((select rid from ids));
  raise exception 'anon ต้องเรียกฟังก์ชันไม่ได้';
exception when insufficient_privilege then null; end $$;
reset role;
