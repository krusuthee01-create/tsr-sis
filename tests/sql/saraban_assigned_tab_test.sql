-- ทดสอบ 0018: แท็บการมอบหมายงาน (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1
-- ไฟล์ต้องรันซ้ำได้
\i supabase/migrations/0018_saraban_assigned_tab.sql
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

-- ธุรการลงรับ 3 เรื่อง: p เสนอ ผอ. ค้างไว้, a มอบหมายครู 1, r ลงรับเฉย ๆ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
insert into t select 'p', (public.saraban_register('{"from_org":"สพป.","subject":"รอเกษียน"}') ->> 'id')::uuid;
insert into t select 'a', (public.saraban_register('{"from_org":"สพป.","subject":"มอบหมายแล้ว"}') ->> 'id')::uuid;
insert into t select 'r', (public.saraban_register('{"from_org":"สพป.","subject":"เพิ่งลงรับ"}') ->> 'id')::uuid;
select public.saraban_propose(pg_temp.get('p'), 'เรียน ผอ.', null);
select public.saraban_propose(pg_temp.get('a'), 'เรียน ผอ.', null);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.saraban_endorse(pg_temp.get('a'), 'teachers', 'ทราบ', array[pg_temp.sid('teacher1@example.com')], null);

-- ผอ.: กำลังดำเนินการ = ลงรับ/เสนอ, การมอบหมายงาน = มอบหมายแล้ว
do $$ begin
  assert exists (select 1 from public.saraban_list(null, 'active', 0) where id = pg_temp.get('p')), 'เสนอ ผอ. อยู่ในกำลังดำเนินการ';
  assert exists (select 1 from public.saraban_list(null, 'active', 0) where id = pg_temp.get('r')), 'ลงรับแล้ว อยู่ในกำลังดำเนินการ';
  assert not exists (select 1 from public.saraban_list(null, 'active', 0) where id = pg_temp.get('a')), 'มอบหมายแล้ว ออกจากกำลังดำเนินการ';
  assert exists (select 1 from public.saraban_list(null, 'assigned', 0) where id = pg_temp.get('a')), 'มอบหมายแล้ว อยู่ในการมอบหมายงาน';
  assert not exists (select 1 from public.saraban_list(null, 'assigned', 0) where id = pg_temp.get('p'));
  assert (select read_count || '/' || recipient_count from public.saraban_list(null, 'assigned', 0) where id = pg_temp.get('a')) = '0/1';
  assert exists (select 1 from public.saraban_list((select receive_no::text from public.saraban_books where id = pg_temp.get('a')), 'assigned', 0)), 'ค้นด้วยเลขรับ';
  assert not exists (select 1 from public.saraban_list('ไม่มีเรื่องนี้', 'assigned', 0));
end $$;

-- มอบหัวหน้า (endorsed) ก็นับว่าเกษียนแล้ว
select pg_temp.as_super();
update public.saraban_books set status = 'endorsed' where id = pg_temp.get('p');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  assert exists (select 1 from public.saraban_list(null, 'assigned', 0) where id = pg_temp.get('p')), 'มอบหัวหน้า อยู่ในการมอบหมายงาน';
  assert not exists (select 1 from public.saraban_list(null, 'active', 0) where id = pg_temp.get('p'));
end $$;

-- จัดเก็บแล้วไม่อยู่ในแท็บใหม่
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select public.saraban_archive(array[pg_temp.get('p')]);
do $$ begin assert not exists (select 1 from public.saraban_list(null, 'assigned', 0) where id = pg_temp.get('p')); end $$;

-- ครูผู้รับเห็น ครูที่ไม่ใช่ผู้รับไม่เห็น
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
do $$ begin assert exists (select 1 from public.saraban_list(null, 'assigned', 0) where id = pg_temp.get('a')); end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
do $$ begin assert not exists (select 1 from public.saraban_list(null, 'assigned', 0) where id = pg_temp.get('a')), 'ไม่ใช่ผู้รับ ไม่เห็น'; end $$;
