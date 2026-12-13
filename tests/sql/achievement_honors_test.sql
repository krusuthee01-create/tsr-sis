-- ทดสอบทำเนียบเกียรติยศสาธารณะ: เฉพาะยืนยันแล้ว+เผยแพร่ · ชื่อนักเรียนย่อ · ภาพตามความยินยอม (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'director@example.com', '{"full_name":"ผู้อำนวยการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;
update public.staff set approved = true;
update public.staff set saraban_role = 'director' where email = 'director@example.com';
insert into public.students (id, citizen_id, prefix, first_name, last_name, status) values
  ('00000000-0000-0000-0000-00000000aa01', 'G0000000001', 'ด.ช.', 'สมมติ', 'นามสกุลลับ', 'studying');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.achievements (category, level, result, title, award_date, publish, photo_consent, photos, certificate) values
  ('competition', 'province', 'gold', 'เผยแพร่มีภาพ', date '2026-11-20', true, true, array['x/a.jpg'], 'x/cert.pdf'),
  ('competition', 'area', 'silver', 'เผยแพร่ไม่มีความยินยอม', date '2026-11-21', true, false, array['x/b.jpg'], null),
  ('competition', 'area', 'bronze', 'ไม่เผยแพร่', date '2026-11-22', false, false, '{}', null),
  ('competition', 'area', 'bronze', 'ยังไม่ยืนยัน', date '2026-11-23', true, true, '{}', null);
insert into public.achievement_people (achievement_id, seq, kind, student_id, name, class_label, role)
select id, 1, 'student', '00000000-0000-0000-0000-00000000aa01', 'ด.ช.สมมติ นามสกุลลับ', 'ป.6/1', 'awardee'
from public.achievements where title = 'เผยแพร่มีภาพ';
insert into public.achievement_people (achievement_id, seq, kind, name, class_label, role)
select id, 1, 'student', 'เด็กหญิงจำลอง นามสกุลซ่อน', 'ป.5/2', 'awardee' from public.achievements where title = 'เผยแพร่ไม่มีความยินยอม';
insert into public.achievement_people (achievement_id, seq, kind, staff_id, name, role)
select id, 2, 'staff', pg_temp.sid('teach1@example.com'), 'ครูหนึ่ง ทดสอบ', 'coach' from public.achievements where title = 'เผยแพร่มีภาพ';

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.achievement_review(id, 'verify') from public.achievements where title <> 'ยังไม่ยืนยัน';

-- ผู้ไม่เข้าสู่ระบบ
select set_config('role', 'anon', false), set_config('request.jwt.claim.sub', '', false);
do $$ declare r record; n int; begin
  select count(*) into n from public.achievement_honors();
  assert n = 2, 'เฉพาะยืนยันแล้ว+เผยแพร่ (ได้ ' || n || ')';
  select * into r from public.achievement_honors() where title = 'เผยแพร่มีภาพ';
  assert r.photos = array['x/a.jpg'], 'มีความยินยอม = แสดงภาพ';
  assert r.people -> 0 ->> 'name' = 'สมมติ (ป.6/1)', 'ชื่อนักเรียนย่อ: ' || (r.people -> 0 ->> 'name');
  assert r.people -> 1 ->> 'name' = 'ครูหนึ่ง ทดสอบ', 'ชื่อครูเต็ม';
  assert r.people::text not like '%นามสกุลลับ%', 'ไม่มีนามสกุลนักเรียน';
  select * into r from public.achievement_honors() where title = 'เผยแพร่ไม่มีความยินยอม';
  assert cardinality(r.photos) = 0, 'ไม่ยินยอม = ไม่มีภาพ';
  assert r.people -> 0 ->> 'name' = 'จำลอง (ป.5/2)', 'ตัดคำนำหน้าจากชื่อที่พิมพ์เอง: ' || (r.people -> 0 ->> 'name');
end $$;
do $$ begin assert (select count(*) from public.achievements) = 0 and (select count(*) from public.achievement_people) = 0, 'anon อ่านตารางตรงไม่ได้ (RLS)'; end $$;
