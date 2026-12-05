-- ทดสอบติดตามงาน ปฏิทิน บันทึกการปฏิบัติงาน (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1
\i supabase/migrations/0020_tasks.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'director@example.com', '{"full_name":"ผู้อำนวยการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'clerk@example.com', '{"full_name":"ธุรการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'teach2@example.com', '{"full_name":"ครูสอง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'teach3@example.com', '{"full_name":"ครูสาม ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'คาดว่าจะ error แต่ไม่ error: %', p_sql;
exception when others then if sqlerrm not like p_like then raise exception 'error ไม่ตรง: % (ได้ %)', p_like, sqlerrm; end if; end $$;
update public.staff set approved = true;
update public.staff set saraban_role = 'director', roles = '{executive}' where email = 'director@example.com';
update public.staff set saraban_role = 'clerk' where email = 'clerk@example.com';
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;

do $$ begin assert (select count(*) from public.work_groups) = 4; end $$;

-- ครูสร้างงานไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error(format('select public.save_task(null, ''งาน'', null, null, ''normal'', null, array[%L]::uuid[])', pg_temp.sid('teach1@example.com')), 'มอบหมายงานได้เฉพาะ%');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$
declare r jsonb; t uuid;
begin
  perform pg_temp.expect_error('select public.save_task(null, ''งาน'', null, null, ''normal'', null, ''{}''::uuid[])', 'กรุณาเลือกผู้รับผิดชอบ%');
  r := public.save_task(null, 'ส่งแผนการสอน', 'ภาคเรียนที่ 2', (select id from public.work_groups where name = 'วิชาการ'), 'urgent',
    public.today_th() - 1, array[pg_temp.sid('teach1@example.com'), pg_temp.sid('teach2@example.com')]);
  assert jsonb_array_length(r -> 'new_staff') = 2, r::text;
  perform public.save_task(null, 'จัดบอร์ด', null, null, 'normal', public.today_th() + 7, array[pg_temp.sid('teach3@example.com')]);
  assert (select count(*) from public.tasks) = 2;
end $$;

-- ครูหนึ่งเห็นเฉพาะงานของตน (รวมผู้รับผิดชอบร่วม) ไม่เห็นงานของครูสาม
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$
declare t uuid := (select id from public.tasks where title = 'ส่งแผนการสอน');
begin
  assert (select count(*) from public.tasks) = 1, 'ครูต้องเห็นเฉพาะงานของตน';
  assert (select count(*) from public.task_assignees) = 2, 'เห็นสถานะผู้รับผิดชอบร่วม';
  perform pg_temp.expect_error(format('select public.report_task(%L, ''blocked'', 10::smallint, '''')', t), 'กรุณาระบุปัญหา%');
  perform public.report_task(t, 'doing', 50::smallint, 'ทำไปครึ่งหนึ่ง');
  perform public.report_task(t, 'done', 10::smallint, 'ส่งแล้ว', array[pg_temp.sid('teach1@example.com')::text || '/plan.pdf']);
  assert (select progress || '/' || status from public.task_assignees where staff_id = pg_temp.sid('teach1@example.com')) = '100/done';
  assert (select count(*) from public.task_updates) = 2;
  perform pg_temp.expect_error(format('select public.report_task(%L, ''done'', 0::smallint, null, array[''x/other.pdf''])', t), 'ไฟล์แนบไม่ถูกต้อง%');
  perform pg_temp.expect_error(format('select public.report_task(%L, ''done'', 0::smallint, null)', (select id from public.tasks where title = 'จัดบอร์ด')), '%');
  -- บันทึกการปฏิบัติงานของตนเอง
  insert into public.work_logs (staff_id, log_date, category, detail, hours, task_id) values (pg_temp.sid('teach1@example.com'), public.today_th(), 'assigned', 'ทำแผนการสอน', 2, t);
  perform pg_temp.expect_error(format('insert into public.work_logs (staff_id, log_date, category, detail) values (%L, current_date, ''other'', ''x'')', pg_temp.sid('teach2@example.com')), '%row-level security%');
  -- ปฏิทิน: ครูอ่านได้ บันทึกไม่ได้
  perform pg_temp.expect_error('insert into public.calendar_events (title, starts_on, ends_on) values (''ประชุม'', current_date, current_date)', '%row-level security%');
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ begin
  assert (select count(*) from public.work_logs) = 0, 'ครูไม่เห็นบันทึกของคนอื่น';
end $$;

-- ธุรการบันทึกปฏิทินได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into public.calendar_events (title, kind, starts_on, ends_on) values ('ประชุมครู', 'meeting', current_date, current_date);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
do $$ begin assert (select count(*) from public.calendar_events) = 1; end $$;

-- ผอ.: ภาพรวม แก้ไขผู้รับผิดชอบ ยกเลิกงาน
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$
declare w record; t uuid := (select id from public.tasks where title = 'ส่งแผนการสอน'); r jsonb;
begin
  select * into w from public.task_workload() where staff_id = pg_temp.sid('teach2@example.com');
  assert w.open_tasks = 1 and w.overdue = 1, w::text;
  assert (select count(*) from public.work_logs) = 1, 'ผอ. อ่านบันทึกได้';
  assert (select count(*) from public.task_director_ids()) >= 1, 'มีรายชื่อ ผอ. สำหรับแจ้งเตือน';
  -- เอาครูหนึ่ง (รายงานแล้ว → คงไว้) และครูสอง (ยังไม่รายงาน → ลบ) ออก เพิ่มครูสาม
  r := public.save_task(t, 'ส่งแผนการสอน', null, null, 'normal', public.today_th(), array[pg_temp.sid('teach3@example.com')]);
  assert (select count(*) from public.task_assignees where task_id = t) = 2, 'ครูที่รายงานแล้วคงไว้';
  assert not exists (select 1 from public.task_assignees where task_id = t and staff_id = pg_temp.sid('teach2@example.com'));
  perform public.comment_task(t, 'ขอบคุณครับ');
  perform public.cancel_task(t);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect_error(format('select public.report_task(%L, ''doing'', 10::smallint, null)', (select id from public.tasks where title = 'ส่งแผนการสอน')), 'งานนี้ถูกยกเลิกแล้ว%');
