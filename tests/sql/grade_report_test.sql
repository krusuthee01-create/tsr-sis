-- ทดสอบระบบแจ้งผลการเรียนออนไลน์ (ข้อมูลสมมติทั้งหมด)
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'academic@example.com', '{"full_name":"วิชาการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'home1@example.com', '{"full_name":"ครูประจำชั้น หนึ่ง"}'),
  ('00000000-0000-0000-0000-0000000000e3', 'home2@example.com', '{"full_name":"ครูประจำชั้น สอง"}'),
  ('00000000-0000-0000-0000-0000000000e4', 'other@example.com', '{"full_name":"ครูอื่น ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.as_anon() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); perform set_config('role', 'anon', false); end $$;
create function pg_temp.as_server() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); perform set_config('role', 'service_role', false); end $$;
update public.staff set approved = true;
update public.staff set roles = array['academic'] where email = 'academic@example.com';

insert into public.academic_years (year) values (2569) on conflict do nothing;
insert into public.classrooms (year, grade, room) values (2569, 'ป.4', 1), (2569, 'ป.4', 2);
insert into public.students (id, citizen_id, student_code, prefix, first_name, last_name, status) values
  ('00000000-0000-0000-0000-00000000bb01', 'G0000000101', '9001', 'ด.ช.', 'สมมติ', 'หนึ่ง', 'studying'),
  ('00000000-0000-0000-0000-00000000bb02', 'G0000000102', '9002', 'ด.ญ.', 'จำลอง', 'สอง', 'studying');
insert into public.enrollments (student_id, year, classroom_id, number) values
  ('00000000-0000-0000-0000-00000000bb01', 2569, (select id from public.classrooms where room = 1), 1),
  ('00000000-0000-0000-0000-00000000bb02', 2569, (select id from public.classrooms where room = 2), 1);
insert into public.homeroom_assignments (classroom_id, staff_id, kind)
select c.id, s.id, 'homeroom' from public.classrooms c, public.staff s
where (c.room = 1 and s.email = 'home1@example.com') or (c.room = 2 and s.email = 'home2@example.com');
create temp table ctx as select (select id from public.classrooms where room = 1) as c1, (select id from public.classrooms where room = 2) as c2;
grant select on ctx to authenticated, anon, service_role;

-- ครูทั่วไปนำเข้าไม่ได้ · เขียนตารางตรงไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e4');
do $$ begin
  perform public.report_import(2569, 1, '[]');
  raise exception 'ครูทั่วไปต้องนำเข้าไม่ได้';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.report_terms (year, term) values (2569, 1);
  raise exception 'ต้องเขียนตารางตรงไม่ได้';
exception when insufficient_privilege then null; end $$;

-- ฝ่ายวิชาการนำเข้า: 2 คนพบ 1 คนไม่พบ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$ declare r jsonb; begin
  r := public.report_import(2569, 1, '[
    {"student_code":"9001","grade_level":"ป.4","data":{"mode":"p46","summary":{"gpa":3.5}}},
    {"student_code":"9002","grade_level":"ป.4","data":{"mode":"p46","summary":{"gpa":2.0}}},
    {"student_code":"8888","grade_level":"ป.4","data":{"mode":"p46"}}]');
  assert (r->>'saved')::int = 2, 'บันทึก 2 คน: ' || r;
  assert r->'unmatched' = '["8888"]'::jsonb, 'ไม่พบ 8888: ' || r;
  assert (select count(*) from public.report_cards) = 2;
  assert (select status from public.report_terms) = 'draft';
end $$;
-- บันทึกประวัติไม่มีเกรด
do $$ begin
  assert not exists (select 1 from public.audit_log where table_name = 'report_cards' and note ~ '3\.5|gpa'), 'audit ต้องไม่มีผลการเรียน';
end $$;

-- ครูประจำชั้นห้อง 1: เห็นเฉพาะห้องตนเอง สร้างรหัสห้องตนเองได้ ห้องอื่นไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
do $$ begin
  assert (select count(*) from public.report_cards) = 1, 'ครูประจำชั้นเห็นห้องตนเอง 1 คน';
  assert public.report_codes_ensure((select c1 from ctx)) = 1;
  assert public.report_codes_ensure((select c1 from ctx)) = 0, 'รันซ้ำไม่สร้างใหม่';
  assert (select count(*) from public.report_access_codes) = 1, 'เห็นรหัสเฉพาะห้องตนเอง';
  begin
    perform public.report_codes_ensure((select c2 from ctx));
    raise exception 'ต้องสร้างรหัสห้องอื่นไม่ได้';
  exception when insufficient_privilege then null; end;
  perform public.report_set_comment(2569, 1, '00000000-0000-0000-0000-00000000bb01', 'ตั้งใจเรียนดีมาก');
  begin
    perform public.report_set_comment(2569, 1, '00000000-0000-0000-0000-00000000bb02', 'x');
    raise exception 'ต้องเขียนความเห็นห้องอื่นไม่ได้';
  exception when insufficient_privilege then null; end;
end $$;

-- ครูอื่นไม่เห็นรหัส/ผล
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e4');
do $$ begin
  assert (select count(*) from public.report_access_codes) = 0, 'ครูอื่นไม่เห็นรหัส';
  assert (select count(*) from public.report_cards) = 0, 'ครูอื่นไม่เห็นผล';
end $$;

-- ผู้ไม่เข้าสู่ระบบ: อ่านตารางไม่ได้ เรียกฟังก์ชันเข้าดูตรงไม่ได้ (ต้องผ่านเซิร์ฟเวอร์)
select pg_temp.as_anon();
do $$ begin
  perform 1 from public.report_cards limit 1;
  raise exception 'anon ต้องอ่าน report_cards ไม่ได้';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform 1 from public.report_access_codes limit 1;
  raise exception 'anon ต้องอ่านรหัสไม่ได้';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.report_lookup('9001', '000000', '1.1.1.1');
  raise exception 'anon ต้องเรียก report_lookup ตรงไม่ได้';
exception when insufficient_privilege then null; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e4');
do $$ begin
  perform public.report_lookup('9001', '000000', '1.1.1.1');
  raise exception 'ผู้ใช้ทั่วไปต้องเรียก report_lookup ตรงไม่ได้';
exception when insufficient_privilege then null; end $$;

-- เซิร์ฟเวอร์: รหัสถูกแต่ยังไม่ประกาศ → not_open
reset role;
create temp table pin as select code from public.report_access_codes where student_id = '00000000-0000-0000-0000-00000000bb01';
grant select on pin to service_role;
select pg_temp.as_server();
do $$ declare r jsonb; begin
  r := public.report_lookup('9001', (select code from pin), '1.1.1.1');
  assert r->>'error' = 'not_open', 'ยังไม่ประกาศ: ' || r;
end $$;

-- ประกาศ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$ begin
  assert public.report_term_publish((select id from public.report_terms), true) = 2;
end $$;

select pg_temp.as_server();
do $$ declare r jsonb; begin
  r := public.report_lookup(' 9001 ', (select code from pin), '1.1.1.1');
  assert r->>'error' is null, 'เข้าดูได้: ' || r;
  assert r->'student'->>'name' = 'ด.ช.สมมติ หนึ่ง', r::text;
  assert jsonb_array_length(r->'reports') = 1;
  assert r->'reports'->0->>'comment' = 'ตั้งใจเรียนดีมาก';
  assert r->'reports'->0->>'classroom' = 'ป.4/1';
  assert r->'reports'->0->'homeroom' = '["ครูประจำชั้น หนึ่ง"]'::jsonb, r::text;
  assert (r->'reports'->0->'data'->'summary'->>'gpa')::numeric = 3.5;
  assert not (r::text ~ 'G0000000101'), 'ต้องไม่มีเลขประชาชน';
  assert (select times from public.report_views) = 1;
end $$;

-- รหัสผิด: ข้อความเดียวกันกับนักเรียนที่ไม่มีอยู่ · ผิด 5 ครั้งล็อก แม้รหัสถูก
do $$ declare r jsonb; i int; begin
  r := public.report_lookup('7777', '123456', '2.2.2.2');
  assert r->>'error' = 'invalid';
  for i in 1..5 loop r := public.report_lookup('9002', '000001', '2.2.2.2'); end loop;
  assert r->>'error' = 'invalid' and (r->>'remaining')::int = 0, r::text;
  r := public.report_lookup('9002', '000001', '3.3.3.3');
  assert r->>'error' = 'locked', 'ล็อกต่อเลขประจำตัว: ' || r;
  assert (r->>'minutes')::int between 1 and 15;
end $$;

-- ล็อกต่อ IP: 30 ครั้ง
do $$ declare r jsonb; i int; begin
  for i in 1..30 loop r := public.report_lookup('6' || lpad(i::text, 3, '0'), '111111', '9.9.9.9'); end loop;
  r := public.report_lookup('9001', (select code from pin), '9.9.9.9');
  assert r->>'error' = 'locked', 'ล็อกต่อ IP: ' || r;
end $$;

-- ครูประจำชั้นสร้างรหัสใหม่ → ปลดล็อก · รหัสเดิมใช้ไม่ได้
reset role;
insert into public.report_access_codes (student_id, code) values ('00000000-0000-0000-0000-00000000bb02', '000002');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e3');
create temp table newpin (code text);
grant all on newpin to authenticated, service_role;
insert into newpin select public.report_code_reset('00000000-0000-0000-0000-00000000bb02');
select pg_temp.as_server();
do $$ declare r jsonb; begin
  r := public.report_lookup('9002', '000002', '4.4.4.4');
  assert r->>'error' = 'invalid', 'รหัสเดิมใช้ไม่ได้: ' || r;
  r := public.report_lookup('9002', (select code from newpin), '4.4.4.4');
  assert r->>'error' is null, 'รหัสใหม่ใช้ได้: ' || r;
end $$;

-- ช่วงเวลา: ปิดแล้ว → not_open · จำกัดระดับชั้น
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select public.report_term_save('{"year":2569,"term":1,"close_at":"2020-01-02T00:00:00Z","open_at":"2020-01-01T00:00:00Z","note":"ปิดดูผลแล้ว"}');
select pg_temp.as_server();
do $$ declare r jsonb; begin
  r := public.report_lookup('9002', (select code from newpin), '5.5.5.5');
  assert r->>'error' = 'not_open', 'ปิดช่วงเวลาแล้ว: ' || r;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select public.report_term_save('{"year":2569,"term":1,"grades":["ป.5"]}');
select pg_temp.as_server();
do $$ declare r jsonb; begin
  r := public.report_lookup('9002', (select code from newpin), '5.5.5.5');
  assert r->>'error' = 'not_open', 'ชั้นอื่นยังไม่ประกาศ: ' || r;
end $$;

-- ลบข้อมูลภาคที่ประกาศแล้วไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$ begin
  perform public.report_remove_term_cards(2569, 1);
  raise exception 'ต้องลบภาคที่ประกาศแล้วไม่ได้';
exception when sqlstate '22023' then null; end $$;
-- นำเข้าซ้ำคงความเห็นเดิม
do $$ begin
  perform public.report_import(2569, 1, '[{"student_code":"9001","grade_level":"ป.4","data":{"mode":"p46","summary":{"gpa":3.0}}}]');
  assert (select comment from public.report_cards where student_id = '00000000-0000-0000-0000-00000000bb01') = 'ตั้งใจเรียนดีมาก';
  assert (select (data->'summary'->>'gpa')::numeric from public.report_cards where student_id = '00000000-0000-0000-0000-00000000bb01') = 3.0;
end $$;
