-- ทดสอบ 0017: แฟ้มจัดเก็บหนังสือรับ (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1
-- ไฟล์ต้องรันซ้ำได้
\i supabase/migrations/0017_saraban_archive.sql
\i supabase/migrations/0022_saraban_list_speed.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'director@example.com', '{"full_name":"ผอ. ใจดี"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'clerk@example.com', '{"full_name":"ธุรการ รับหนังสือ"}'),
  ('00000000-0000-0000-0000-0000000000a5', 'teacher1@example.com', '{"full_name":"ครู หนึ่ง"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'teacher2@example.com', '{"full_name":"ครู สอง"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); perform set_config('role', 'service_role', false); end $$;
create function pg_temp.as_super() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '', false); perform set_config('role', 'postgres', false); end $$;
create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'คาดว่าจะ error แต่ไม่ error: %', p_sql;
exception when others then if sqlerrm not like p_like then raise exception 'error ไม่ตรง: % (ได้ %)', p_like, sqlerrm; end if; end $$;
update public.staff set approved = true;
update public.staff set saraban_role = 'director' where email = 'director@example.com';
update public.staff set saraban_role = 'clerk' where email = 'clerk@example.com';
create temp table t (k text primary key, v uuid);
grant all on t to authenticated, service_role;
create function pg_temp.get(p text) returns uuid language sql as $$ select v from t where k = p $$;
create function pg_temp.sid(p text) returns uuid language sql as $$ select id from public.staff where email = p $$;

-- ธุรการลงรับพร้อมกลุ่มงาน / ไม่ระบุ / ค่าไม่ถูกต้อง
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
insert into t select 'b', (public.saraban_register('{"from_org":"สพป.แพร่ เขต 1","subject":"เร่งรัดการเบิกจ่ายงบประมาณ","category":"budget"}') ->> 'id')::uuid;
insert into t select 'n', (public.saraban_register('{"from_org":"อบต.","subject":"ประชาสัมพันธ์"}') ->> 'id')::uuid;
insert into t select 'd', (public.saraban_register('{"from_org":"สพฐ.","subject":"เร่งด่วน","category":"academic"}') ->> 'id')::uuid;
select pg_temp.expect_error($$select public.saraban_register('{"from_org":"x","subject":"y","category":"bogus"}')$$, '%กลุ่มงานไม่ถูกต้อง%');
do $$ begin
  assert (select category from public.saraban_books where id = pg_temp.get('b')) = 'budget';
  assert (select category from public.saraban_books where id = pg_temp.get('n')) is null;
  assert (select count(*) from public.saraban_list(null, 'uncategorized', 0)) = 1, 'ยังไม่กำหนดกลุ่มงาน';
  assert public.saraban_org_category(' สพป.แพร่ เขต 1 ') = 'budget', 'แนะนำจากหน่วยงานเดิม';
  assert public.saraban_org_category('ไม่เคยส่ง') is null;
end $$;

-- ครูทำงานของสำนักงานไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select pg_temp.expect_error($$select public.saraban_set_category(array[pg_temp.get('n')], 'general')$$, '%เฉพาะผู้อำนวยการหรือธุรการ%');
select pg_temp.expect_error($$select public.saraban_archive(array[pg_temp.get('n')])$$, '%เฉพาะผู้อำนวยการหรือธุรการ%');
select pg_temp.expect_error($$select public.saraban_reopen(pg_temp.get('n'))$$, '%เฉพาะผู้อำนวยการหรือธุรการ%');
select pg_temp.expect_error($$select public.saraban_auto_close()$$, '%permission denied%');
select pg_temp.expect_error($$select * from public.saraban_drive_sync_queue(10)$$, '%permission denied%');
select pg_temp.expect_error($$select public.saraban_drive_mark(pg_temp.get('n'), true)$$, '%permission denied%');

-- ธุรการกำหนดกลุ่มงานหลายเรื่อง (เรื่องที่ตรงอยู่แล้วไม่นับ)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error($$select public.saraban_set_category(array[pg_temp.get('n')], 'bogus')$$, '%กลุ่มงานไม่ถูกต้อง%');
do $$ begin
  assert public.saraban_set_category(array[pg_temp.get('n'), pg_temp.get('b')], 'budget') = 1;
  assert public.saraban_set_category(array[pg_temp.get('n')], 'general') = 1;
  assert (select count(*) from public.saraban_actions where book_id = pg_temp.get('n') and action = 'categorize') = 2;
  assert (select count(*) from public.saraban_list(null, 'uncategorized', 0)) = 0;
end $$;

-- เสนอ → ผอ. มอบครู 2 คน
select public.saraban_propose(pg_temp.get('b'), 'เรียน ผอ.', null);
select public.saraban_propose(pg_temp.get('d'), 'เรียน ผอ.', null);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.saraban_endorse(pg_temp.get('b'), 'teachers', 'ทราบ', array[pg_temp.sid('teacher1@example.com'), pg_temp.sid('teacher2@example.com')], null);
select public.saraban_endorse(pg_temp.get('d'), 'teachers', 'ทราบ', array[pg_temp.sid('teacher1@example.com')], null);
do $$ begin
  assert public.saraban_auto_close_on(pg_temp.get('b')) is null, 'ยังอ่านไม่ครบ';
  assert (select read_count || '/' || recipient_count from public.saraban_list(null, 'all', 0) where id = pg_temp.get('b')) = '0/2';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select public.saraban_mark_read(pg_temp.get('b'));
select public.saraban_mark_read(pg_temp.get('d'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
select public.saraban_mark_read(pg_temp.get('b'));
do $$ begin
  assert public.saraban_auto_close_on(pg_temp.get('b')) = public.today_th() + 7, 'อ่านครบวันนี้ → อีก 7 วัน';
  assert (select auto_close_on from public.saraban_list(null, 'all', 0) where id = pg_temp.get('b')) = public.today_th() + 7;
end $$;

-- ยังไม่ถึงกำหนด: งานกลางคืนไม่จัดเก็บ
select pg_temp.as_service();
do $$ begin assert public.saraban_auto_close() = 0; end $$;

-- อ่านครบมาแล้ว 8 วัน / เลยวันกำหนดแล้ว → จัดเก็บอัตโนมัติ
select pg_temp.as_super();
update public.saraban_recipients set read_at = now() - interval '8 days' where book_id = pg_temp.get('b');
update public.saraban_books set due_date = public.today_th() - 1 where id = pg_temp.get('d');
do $$ begin assert public.saraban_auto_close_on(pg_temp.get('d')) = public.today_th(), 'เลยวันกำหนด → จัดเก็บได้เลย'; end $$;
select pg_temp.as_service();
do $$ begin
  assert public.saraban_auto_close() = 2;
  assert public.saraban_auto_close() = 0, 'รันซ้ำไม่จัดเก็บซ้ำ';
end $$;
select pg_temp.as_super();
do $$ begin
  assert (select status || '|' || category from public.saraban_books where id = pg_temp.get('b')) = 'closed|budget';
  assert (select closed_at is not null and closed_by is null from public.saraban_books where id = pg_temp.get('b')), 'อัตโนมัติ: ไม่มีผู้จัดเก็บ';
  assert (select count(*) from public.saraban_actions where book_id = pg_temp.get('b') and action = 'archive' and actor is null) = 1;
end $$;

-- ครูที่เป็นผู้รับเห็นในแฟ้มจัดเก็บ ไม่อยู่ในกำลังดำเนินการ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
do $$ begin
  assert exists (select 1 from public.saraban_list(null, 'archive', 0) where id = pg_temp.get('b'));
  assert not exists (select 1 from public.saraban_list(null, 'active', 0) where id = pg_temp.get('b'));
  assert exists (select 1 from public.saraban_list(null, 'archive', 0, null, null, 'budget') where id = pg_temp.get('b'));
  assert not exists (select 1 from public.saraban_list(null, 'archive', 0, null, null, 'academic') where id = pg_temp.get('b'));
  assert not exists (select 1 from public.saraban_list(null, 'archive', 0) where id = pg_temp.get('d')), 'ไม่ใช่ผู้รับ ไม่เห็น';
end $$;
select pg_temp.expect_error($$select * from public.saraban_list(null, 'bogus', 0)$$, '%ตัวกรองไม่ถูกต้อง%');

-- ธุรการ: จำนวนในแฟ้ม + จัดเก็บเอง (ไม่มีกลุ่มงาน → อื่น ๆ)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
insert into t select 'm', (public.saraban_register('{"from_org":"ชมรม","subject":"แจ้งเพื่อทราบ"}') ->> 'id')::uuid;
do $$ begin
  assert public.saraban_archive(array[pg_temp.get('m'), pg_temp.get('b')]) = 1, 'เรื่องที่จัดเก็บแล้วไม่นับ';
  assert (select status || '|' || category from public.saraban_books where id = pg_temp.get('m')) = 'closed|other';
  assert (select closed_by from public.saraban_books where id = pg_temp.get('m')) = pg_temp.sid('clerk@example.com');
  assert (select n from public.saraban_archive_counts() where category = 'budget') = 1;
  assert (select n from public.saraban_archive_counts() where category = 'other') = 1;
  assert (select sum(n) from public.saraban_archive_counts(public.saraban_year())) = 3;
  assert (select count(*) from public.saraban_archive_counts(public.saraban_year() + 1)) = 0;
  assert (select array_agg(y) from public.saraban_archive_years() y) = array[public.saraban_year()];
end $$;

-- Drive: คิวย้ายเข้าแฟ้ม → ย้ายแล้วออกจากคิว → เปลี่ยนกลุ่มงานต้องย้ายใหม่
select pg_temp.as_service();
do $$ begin
  assert (select count(*) from public.saraban_drive_sync_queue(50) where to_archive) = 3;
  perform public.saraban_drive_mark(pg_temp.get('b'), true);
  perform public.saraban_drive_mark(pg_temp.get('m'), true, false);
  assert not exists (select 1 from public.saraban_drive_sync_queue(50) where book_id = pg_temp.get('b'));
  assert (select drive_sync_attempts from public.saraban_books where id = pg_temp.get('m')) = 1, 'ล้มเหลวนับครั้ง';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select public.saraban_set_category(array[pg_temp.get('b')], 'personnel');
select pg_temp.as_service();
do $$ begin
  assert (select category from public.saraban_drive_sync_queue(50) where book_id = pg_temp.get('b')) = 'personnel';
  perform public.saraban_drive_mark(pg_temp.get('b'), true);
end $$;

-- นำกลับมาดำเนินการ: กลับขั้นมอบผู้รับ ไม่จัดเก็บอัตโนมัติอีก และไฟล์ต้องย้ายกลับ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error($$select public.saraban_reopen(pg_temp.get('n'))$$, '%ไม่ได้อยู่ในแฟ้มจัดเก็บ%');
select public.saraban_reopen(pg_temp.get('b'), 'ต้องรายงานเพิ่ม');
select public.saraban_reopen(pg_temp.get('m'));
do $$ begin
  assert (select status || '|' || coalesce(current_holder::text, '-') || '|' || (closed_at is null)::text
          from public.saraban_books where id = pg_temp.get('b')) = 'assigned|-|true';
  assert (select status from public.saraban_books where id = pg_temp.get('m')) = 'registered';
  assert (select current_holder from public.saraban_books where id = pg_temp.get('m')) = pg_temp.sid('director@example.com');
  assert public.saraban_auto_close_on(pg_temp.get('b')) is null, 'นำกลับแล้วไม่จัดเก็บเอง';
  assert (select auto_close_on from public.saraban_list(null, 'all', 0) where id = pg_temp.get('b')) is null, 'รายการ: นำกลับแล้วไม่จัดเก็บเอง';
end $$;
select pg_temp.as_service();
do $$ begin
  assert (select not to_archive from public.saraban_drive_sync_queue(50) where book_id = pg_temp.get('b')), 'ย้ายกลับโฟลเดอร์งาน';
  assert not exists (select 1 from public.saraban_drive_sync_queue(50) where book_id = pg_temp.get('m')), 'ยังไม่เคยย้าย ไม่ต้องย้ายกลับ';
  assert public.saraban_auto_close() = 0;
end $$;

-- ปิดเรื่องจากการเกษียนเดิม = จัดเก็บ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select public.saraban_propose(pg_temp.get('n'), 'เรียน ผอ.', null);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.saraban_endorse(pg_temp.get('n'), 'close', null, '{}', null);
do $$ begin
  assert (select status || '|' || category || '|' || (closed_by = pg_temp.sid('director@example.com'))::text
          from public.saraban_books where id = pg_temp.get('n')) = 'closed|general|true';
end $$;

-- สิทธิ์: authenticated เรียกงานกลางคืนไม่ได้
select pg_temp.as_super();
do $$ begin
  assert not has_function_privilege('authenticated', 'public.saraban_auto_close()', 'execute');
  assert not has_function_privilege('authenticated', 'public.saraban_drive_sync_queue(int)', 'execute');
  assert not has_function_privilege('authenticated', 'public.saraban_drive_mark(uuid, boolean, boolean)', 'execute');
  assert has_function_privilege('service_role', 'public.saraban_auto_close()', 'execute');
  assert has_function_privilege('authenticated', 'public.saraban_archive(uuid[])', 'execute');
  assert not has_table_privilege('authenticated', 'public.saraban_drive_folders', 'select');
end $$;
