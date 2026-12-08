-- ทดสอบตารางงาน: สิทธิ์ลงนัด การมองเห็น เช็กชื่อ QR + รัศมี แจ้งเตือนล่วงหน้า ICS (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'director@example.com', '{"full_name":"ผู้อำนวยการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'head@example.com', '{"full_name":"หัวหน้า ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'head2@example.com', '{"full_name":"หัวหน้าสอง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'teach2@example.com', '{"full_name":"ครูสอง ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'คาดว่าจะ error แต่ไม่ error: %', p_sql;
exception when others then if sqlerrm not like p_like then raise exception 'error ไม่ตรง: % (ได้ %)', p_like, sqlerrm; end if; end $$;
update public.staff set approved = true;
update public.staff set saraban_role = 'director' where email = 'director@example.com';
update public.staff set saraban_role = 'head' where email in ('head@example.com', 'head2@example.com');
update public.school_settings set school_lat = 14.000000, school_lng = 100.000000;
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;

-- ครูลงนัดไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error('insert into public.calendar_events (title, starts_on, ends_on) values (''x'', current_date, current_date)', '%row-level security%');

-- หัวหน้ากลุ่มงานลงนัดได้ · ผู้สร้างถูกตั้งเป็นตนเองแม้ส่งค่าอื่นมา
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
insert into public.calendar_events (title, kind, starts_on, ends_on, start_time, created_by, checkin, checkin_geofence, remind_minutes)
values ('ประชุมกลุ่มงาน', 'meeting', (now() at time zone 'Asia/Bangkok')::date, (now() at time zone 'Asia/Bangkok')::date, '23:59', pg_temp.sid('director@example.com'), true, true, 1440);
insert into public.calendar_events (title, kind, starts_on, ends_on, visibility, staff_ids)
values ('อบรมเฉพาะ', 'training', current_date + 3, current_date + 3, 'related', array[pg_temp.sid('teach1@example.com')]);
select pg_temp.expect_error('insert into public.calendar_events (title, kind, starts_on, ends_on) values (''x'', ''party'', current_date, current_date)', '%kind_check%');
do $$ begin
  assert (select created_by from public.calendar_events where title = 'ประชุมกลุ่มงาน') = pg_temp.sid('head@example.com'), 'created_by ต้องเป็นผู้บันทึก';
  assert (select owner_id from public.calendar_events where title = 'ประชุมกลุ่มงาน') = pg_temp.sid('head@example.com'), 'owner ค่าเริ่มต้น = ผู้สร้าง';
end $$;

-- การมองเห็น: ครูสองไม่เห็นรายการเฉพาะผู้เกี่ยวข้อง · ครูหนึ่งเห็น
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ begin assert (select count(*) from public.calendar_events) = 1, 'ครูสองเห็นเฉพาะรายการทุกคน'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin assert (select count(*) from public.calendar_events) = 2, 'ครูหนึ่งเห็นรายการที่เกี่ยวข้อง'; end $$;

-- หัวหน้าอีกคนแก้/ลบรายการของคนอื่นไม่ได้ · ผอ. แก้ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ begin
  update public.calendar_events set title = 'แก้' where title = 'ประชุมกลุ่มงาน';
  assert not found, 'หัวหน้าอื่นแก้ไม่ได้';
  perform pg_temp.expect_error(format('select public.event_qr(%L)', (select id from public.calendar_events where title = 'ประชุมกลุ่มงาน')), 'เฉพาะผู้จัด%');
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$ begin
  update public.calendar_events set place = 'ห้องประชุม' where title = 'ประชุมกลุ่มงาน';
  assert found, 'ผอ. แก้ได้';
  update public.calendar_events set owner_id = pg_temp.sid('teach2@example.com') where title = 'อบรมเฉพาะ';
end $$;
-- ผู้รับผิดชอบ (ครู) แก้รายการของตนได้ แต่ลบไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ begin
  update public.calendar_events set detail = 'เตรียมเอกสาร' where title = 'อบรมเฉพาะ';
  assert found, 'ผู้รับผิดชอบแก้ได้';
  delete from public.calendar_events where title = 'อบรมเฉพาะ';
  assert not found, 'ผู้รับผิดชอบลบไม่ได้';
end $$;

-- เช็กชื่อ: ผู้จัดขอ QR · ครูสแกนด้วยรหัสถูก/ผิด · ตรวจรัศมี
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
create temp table qr as select public.event_qr((select id from public.calendar_events where title = 'ประชุมกลุ่มงาน')) ->> 'code' as code;
grant select on qr to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$
declare e uuid := (select id from public.calendar_events where title = 'ประชุมกลุ่มงาน'); c text := (select code from qr); r jsonb;
begin
  perform pg_temp.expect_error('select * from public.event_checkin_keys', '%permission denied%');
  perform pg_temp.expect_error(format('select public.event_qr(%L)', e), 'เฉพาะผู้จัด%');
  perform pg_temp.expect_error(format('select public.event_checkin(%L, ''bad'', 14, 100, 10)', e), 'QR หมดอายุ%');
  perform pg_temp.expect_error(format('select public.event_checkin(%L, %L)', e, c), 'ต้องเปิดตำแหน่ง%');
  perform pg_temp.expect_error(format('select public.event_checkin(%L, %L, 14.05, 100, 10)', e, c), 'อยู่ห่างจากโรงเรียน%');
  perform pg_temp.expect_error('insert into public.event_checkins (event_id, staff_id) values (gen_random_uuid(), gen_random_uuid())', '%permission denied%');
  r := public.event_checkin(e, c, 14.001, 100.001, 20);
  assert not (r ->> 'already')::boolean, r::text;
  r := public.event_checkin(e, c, 14.001, 100.001, 20);
  assert (r ->> 'already')::boolean, 'ซ้ำ = เช็กแล้ว';
  assert (select distance_m from public.event_checkins where staff_id = pg_temp.sid('teach1@example.com')) between 100 and 200;
  assert (select count(*) from public.event_checkins) = 1, 'ครูเห็นเฉพาะของตน';
end $$;

-- ผู้จัดทำเครื่องหมาย ลา · เห็นรายชื่อทั้งหมด · รายงาน
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$
declare e uuid := (select id from public.calendar_events where title = 'ประชุมกลุ่มงาน'); r record;
begin
  perform public.event_mark(e, pg_temp.sid('teach2@example.com'), 'leave');
  perform pg_temp.expect_error(format('select public.event_mark(%L, %L, ''x'')', e, pg_temp.sid('teach2@example.com')), 'สถานะไม่ถูกต้อง%');
  assert (select count(*) from public.event_checkins where event_id = e) = 2;
  select * into r from public.event_report(current_date - 1, current_date + 1) where id = e;
  assert r.invited = 5 and r.present = 1 and r.leave = 1, r::text;
  assert (select count(*) from public.event_report(current_date, current_date + 7, 'training')) = 1;
end $$;

-- ผู้ใช้เรียกงานตั้งเวลา/ICS โดยตรงไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error('select * from public.event_due_reminders()', '%permission denied%');
select pg_temp.expect_error('select * from public.ics_events(''x'')', '%permission denied%');
create temp table tok as select public.ics_token() as t;
grant select on tok to authenticated;
do $$ begin
  assert public.ics_token() = (select t from tok), 'ไม่หมุน = ลิงก์เดิม';
  assert public.ics_token(true) <> (select t from tok), 'หมุนแล้วเปลี่ยน';
end $$;

-- เซิร์ฟเวอร์: เตือนล่วงหน้า 1 วัน (ครั้งเดียว) · สรุปประจำวัน · ICS
reset role;
do $$
declare n int;
begin
  select count(*) into n from public.event_due_reminders();
  assert n = 1, 'ต้องเตือนรายการวันนี้ 1 รายการ ได้ ' || n;
  select count(*) into n from public.event_due_reminders();
  assert n = 0, 'เตือนครั้งเดียว';
  update public.calendar_events set start_time = '23:58' where title = 'ประชุมกลุ่มงาน';
  assert (select reminded_at from public.calendar_events where title = 'ประชุมกลุ่มงาน') is null, 'เลื่อนเวลา = เตือนใหม่';
  assert (select count(*) from public.event_daily_digest()) = 5, 'สรุปวันนี้ให้ทุกคน (รายการไม่ระบุผู้เกี่ยวข้อง)';
  assert public.scheduler_claim('digest', '2026-12-08') and not public.scheduler_claim('digest', '2026-12-08');
  assert (select count(*) from public.ics_events((select token from public.staff_ics_tokens where staff_id = pg_temp.sid('teach1@example.com')))) = 2;
  assert (select count(*) from public.ics_events('short')) = 0;
end $$;
