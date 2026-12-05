-- ทดสอบระบบส่งงานครู: ส่งแผน → ผอ. ตรวจ → ส่งคืนแก้ไข → ส่งใหม่ → อนุมัติ · สิทธิ์การเห็น · นำเข้าข้อมูลเดิม (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'director@example.com', '{"full_name":"ผู้อำนวยการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e1', 'academic@example.com', '{"full_name":"วิชาการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'teach2@example.com', '{"full_name":"ครูสอง ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'คาดว่าจะ error แต่ไม่ error: %', p_sql;
exception when others then if sqlerrm not like p_like then raise exception 'error ไม่ตรง: % (ได้ %)', p_like, sqlerrm; end if; end $$;
update public.staff set approved = true;
update public.staff set saraban_role = 'director' where email = 'director@example.com';
update public.staff set roles = '{academic}' where email = 'academic@example.com';
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- ครูหนึ่งสร้างร่างแผน
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$
declare s uuid;
begin
  perform pg_temp.expect_error('select public.work_save(null, ''{"kind":"lesson_plan","year":2569,"term":2,"title":" "}'')', 'กรุณาระบุรายวิชา%');
  s := public.work_save(null, '{"kind":"lesson_plan","year":2569,"term":2,"learning_area":"คณิตศาสตร์","subject_code":"ค16101","title":"แผนที่ 1 เศษส่วน","grade_label":"ป.6"}');
  insert into ids values ('s', s);
  assert (select status from public.work_submissions where id = s) = 'draft';
  assert public.work_can_upload(s);
  -- ครูเรียกบันทึกไฟล์เองไม่ได้ (ต้องผ่านเซิร์ฟเวอร์ที่ตรวจไฟล์ใน Drive)
  perform pg_temp.expect_error(format('select public.work_add_file(%L, ''x'', ''a.pdf'', 10, %L)', s, pg_temp.sid('teach1@example.com')), '%permission denied%');
end $$;

-- เซิร์ฟเวอร์ (service role) บันทึกไฟล์ → รอตรวจ
reset role;
do $$
declare s uuid := (select v from ids where k = 's');
begin
  perform pg_temp.expect_error(format('select public.work_add_file(%L, ''drv0'', ''a.pdf'', 10, %L)', s, pg_temp.sid('teach2@example.com')), 'ไม่พบงานนี้%');
  perform public.work_add_file(s, 'drv1', 'แผน1.pdf', 1000, pg_temp.sid('teach1@example.com'));
  assert (select status from public.work_submissions where id = s) = 'pending';
  assert (select submitted_at is not null from public.work_submissions where id = s);
  assert (select action from public.work_events where submission_id = s order by id desc limit 1) = 'submit';
end $$;

-- ครูสองไม่เห็นงานของครูหนึ่ง แก้/ลบไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$
declare s uuid := (select v from ids where k = 's');
begin
  assert (select count(*) from public.work_submissions) = 0, 'ครูสองต้องไม่เห็นงานของคนอื่น';
  assert (select count(*) from public.work_files) = 0;
  assert not public.work_can_upload(s);
  perform pg_temp.expect_error(format('select public.work_save(%L, ''{"title":"x"}'')', s), 'แก้ไขได้เฉพาะงานของตนเอง%');
  perform pg_temp.expect_error(format('select public.work_delete(%L)', s), 'ไม่มีสิทธิ์ลบ%');
  perform pg_temp.expect_error(format('select public.work_review(%L, ''approved'', ''{}'')', s), 'ตรวจงานได้เฉพาะ%');
end $$;

-- วิชาการเห็นทุกงาน แต่ตรวจไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$
declare s uuid := (select v from ids where k = 's');
begin
  assert (select count(*) from public.work_submissions) = 1;
  perform pg_temp.expect_error(format('select public.work_review(%L, ''approved'', ''{}'')', s), 'ตรวจงานได้เฉพาะ%');
end $$;

-- ผอ. ส่งคืนแก้ไข (ต้องระบุสิ่งที่ต้องแก้)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$
declare s uuid := (select v from ids where k = 's');
begin
  perform pg_temp.expect_error(format('select public.work_review(%L, ''returned'', ''{"strength":"ดี"}'')', s), 'กรุณาระบุสิ่งที่ต้องแก้ไข%');
  assert public.work_review(s, 'returned', '{"development":"เพิ่มการวัดผล"}') = pg_temp.sid('teach1@example.com');
  assert (select status || '|' || (review ->> 'development') from public.work_submissions where id = s) = 'returned|เพิ่มการวัดผล';
end $$;

-- ครูลบไฟล์สุดท้ายไม่ได้ อัปโหลดใหม่แล้วกลับเป็นรอตรวจ จึงลบไฟล์เดิมได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error(format('select public.work_remove_file(%L)', (select id from public.work_files limit 1)), 'ต้องมีไฟล์อย่างน้อย 1 ไฟล์%');
reset role;
select public.work_add_file((select v from ids where k = 's'), 'drv2', 'แผน1-แก้.pdf', 1200, pg_temp.sid('teach1@example.com'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$
declare s uuid := (select v from ids where k = 's');
begin
  assert (select status from public.work_submissions where id = s) = 'pending';
  assert (select action from public.work_events where submission_id = s order by id desc limit 1) = 'resubmit';
  assert public.work_remove_file((select id from public.work_files where drive_file_id = 'drv1')) = 'drv1';
  assert (select count(*) from public.work_files) = 1;
end $$;

-- ผอ. อนุมัติ → ครูแก้ไข/ลบ/อัปโหลดไม่ได้อีก
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.work_review((select v from ids where k = 's'), 'approved', '{"strength":"กิจกรรมหลากหลาย","suggestion":"เห็นควรอนุมัติ"}');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$
declare s uuid := (select v from ids where k = 's');
begin
  assert (select status || '|' || coalesce(review ->> 'development', '-') || '|' || reviewed_by_name from public.work_submissions where id = s) like 'approved|-|%';
  assert not public.work_can_upload(s);
  perform pg_temp.expect_error(format('select public.work_save(%L, ''{"title":"x"}'')', s), 'งานนี้อนุมัติแล้ว%');
  perform pg_temp.expect_error(format('select public.work_delete(%L)', s), 'ไม่มีสิทธิ์ลบ%');
  -- งานร่างของตนเองลบได้
  perform public.work_delete(public.work_save(null, '{"kind":"post_teaching","year":2569,"term":2,"title":"บันทึกสัปดาห์ที่ 1"}'));
  assert (select count(*) from public.work_submissions) = 1;
end $$;

-- นำเข้าข้อมูลเดิม: ครูทำไม่ได้ · ผอ. นำเข้าซ้ำได้ไม่เพิ่มแถว
select pg_temp.expect_error('select public.work_import(''[]'')', 'นำเข้าได้เฉพาะ%');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$
declare p jsonb := jsonb_build_array(
  jsonb_build_object('legacy_id', 'LES-1', 'kind', 'lesson_plan', 'staff_id', pg_temp.sid('teach2@example.com'), 'year', 2569, 'term', 1,
    'title', 'แผนที่ 1', 'status', 'approved', 'review', '{"suggestion":"ดี"}', 'submitted_at', '2026-05-14T23:00:00+07:00',
    'file_url', 'https://drive.google.com/file/d/abc/view', 'file_name', 'แผน.pdf'),
  jsonb_build_object('legacy_id', 'POS-1', 'kind', 'post_teaching', 'staff_id', pg_temp.sid('teach2@example.com'), 'year', 2569, 'term', 1,
    'title', 'บันทึก 1', 'status', 'pending', 'submitted_at', '2026-05-20T10:00:00+07:00'));
declare r jsonb;
begin
  r := public.work_import(p);
  assert r = '{"inserted": 2, "updated": 0}', r::text;
  r := public.work_import(p);
  assert r = '{"inserted": 0, "updated": 2}', r::text;
  assert (select count(*) from public.work_files where external_url is not null) = 1;
  assert (select count(*) from public.work_submissions) = 3;
end $$;
