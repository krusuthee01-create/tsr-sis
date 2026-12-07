-- นำเข้า วPA จากระบบเดิม: ผอ. (ผู้ดูแล วPA) นำเข้าได้ · ครูทั่วไปนำเข้าไม่ได้ (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'director@example.com', '{"full_name":"ผู้อำนวยการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'teach2@example.com', '{"full_name":"ครูสอง ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin execute p_sql; raise exception 'คาดว่าจะ error แต่ไม่ error: %', p_sql;
exception when others then if sqlerrm not like p_like then raise exception 'error ไม่ตรง: % (ได้ %)', p_like, sqlerrm; end if; end $$;
update public.staff set approved = true;
update public.staff set saraban_role = 'director', roles = '{executive}' where email = 'director@example.com';
create temp table payload (p jsonb);
insert into payload
select jsonb_build_object(
  'settings', jsonb_build_object('year', 2570, 'is_open', true, 'pa1_mode', 'open', 'pa2_mode', 'closed', 'pa3_mode', 'closed'),
  'members', jsonb_build_array(jsonb_build_object('year', 2569, 'staff_id', t1, 'learning_area', 'คณิตศาสตร์')),
  'submissions', jsonb_build_array(
    jsonb_build_object('legacy_id', 'pa:1', 'staff_id', t1, 'year', 2568, 'round', 'PA1', 'title', 'ข้อตกลง', 'url', 'https://drive.google.com/x1', 'acknowledged', true, 'created_at', '2025-10-05T09:00:00+07:00'),
    jsonb_build_object('legacy_id', 'pa:2', 'staff_id', t1, 'year', 2569, 'round', 'PA2', 'title', 'รายงานผล', 'url', 'https://docs.google.com/x2', 'acknowledged', true),
    jsonb_build_object('legacy_id', 'pa:3', 'staff_id', t1, 'year', 2570, 'round', 'PA1', 'title', 'ข้อตกลง', 'url', 'https://drive.google.com/x3', 'acknowledged', false)),
  'evaluations', jsonb_build_array(jsonb_build_object('year', 2569, 'staff_id', t1, 'at', '2026-09-01T10:00:00+07:00', 'members', jsonb_build_array(
    jsonb_build_object('slot', 1, 'staff_id', d, 'name', 'ผู้อำนวยการ ทดสอบ', 'total', 85),
    jsonb_build_object('slot', 2, 'staff_id', t2, 'name', 'ครูสอง ทดสอบ', 'total', 80),
    jsonb_build_object('slot', 3, 'staff_id', null, 'name', 'ผู้ทรงคุณวุฒิ ภายนอก', 'total', 78)))))
from (select (select id from public.staff where email = 'teach1@example.com') t1, (select id from public.staff where email = 'teach2@example.com') t2,
             (select id from public.staff where email = 'director@example.com') d) x;
grant select on payload to authenticated;

-- ครูทั่วไปนำเข้าไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error('select public.pa_import((select p from payload))', 'นำเข้าได้เฉพาะผู้ดูแล วPA%');

-- ผอ. นำเข้าได้ และนำเข้าซ้ำไม่เพิ่มซ้ำ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$
declare r jsonb;
begin
  r := public.pa_import((select p from payload));
  assert (r ->> 'submissions')::int = 3 and (r ->> 'evaluations')::int = 1, r::text;
  r := public.pa_import((select p from payload));
end $$;
reset role;
do $$
begin
  assert (select count(*) from public.pa_submissions) = 3;
  assert (select count(*) from public.pa_submissions where status = 'submitted') = 1;
  assert (select string_agg(distinct year::text, ',' order by year::text) from public.pa_members) = '2568,2569,2570';
  assert (select count(*) from public.pa_scores where year = 2569 and legacy) = 3;
  assert (select passed and avg = 81 from public.pa_results where year = 2569);
  assert (select count(*) from public.pa_externals) = 1;
  assert exists (select 1 from public.pa_settings where year = 2570);
end $$;
