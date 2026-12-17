-- ทดสอบรูปโปรไฟล์ครู (ข้อมูลสมมติ): ครูเปลี่ยนรูปตนเองได้ เปลี่ยนของคนอื่นไม่ได้ ผู้ดูแลเปลี่ยนแทนได้ ผู้ไม่เข้าสู่ระบบทำไม่ได้
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'admin@example.com', '{"full_name":"ผู้ดูแล ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'teach1@example.com', '{"full_name":"ครูหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'teach2@example.com', '{"full_name":"ครูสอง ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;
update public.staff set approved = true;
update public.staff set roles = array['admin'] where email = 'admin@example.com';
create temp table ids as select pg_temp.sid('teach1@example.com') t1, pg_temp.sid('teach2@example.com') t2;
grant select on ids to authenticated, anon;

-- ครูหนึ่งตั้งรูปของตนเอง: ครั้งแรกไม่มีรูปเดิม
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  assert public.set_staff_photo((select t1 from ids), 'fileAAAAAAAAAAAA') is null, 'ครั้งแรกไม่มีรูปเดิม';
  assert (public.my_profile() ->> 'photo_file_id') = 'fileAAAAAAAAAAAA', 'my_profile คืนรหัสรูป';
  -- เปลี่ยนรูป: คืนรหัสเดิมเพื่อทิ้งไฟล์
  assert public.set_staff_photo((select t1 from ids), 'fileBBBBBBBBBBBB') = 'fileAAAAAAAAAAAA', 'คืนรหัสรูปเดิม';
  -- บันทึกรหัสเดิมซ้ำ: ไม่คืนอะไร (ไม่ทิ้งไฟล์ที่ใช้อยู่)
  assert public.set_staff_photo((select t1 from ids), 'fileBBBBBBBBBBBB') is null, 'รหัสเดิมซ้ำไม่ต้องทิ้งไฟล์';
end $$;
-- เปลี่ยนรูปคนอื่นไม่ได้
do $$ begin
  perform public.set_staff_photo((select t2 from ids), 'fileCCCCCCCCCCCC');
  raise exception 'ครูต้องเปลี่ยนรูปคนอื่นไม่ได้';
exception when insufficient_privilege then null; end $$;
-- รหัสไฟล์แปลก ๆ ถูกปฏิเสธ
do $$ begin
  perform public.set_staff_photo((select t1 from ids), '../etc/passwd');
  raise exception 'รหัสไฟล์ผิดรูปแบบต้องถูกปฏิเสธ';
exception when invalid_parameter_value then null; end $$;
-- แก้ตารางตรงไม่ได้ (ครูไม่ใช่ admin): update ไม่กระทบแถวใด
update public.staff set photo_file_id = 'fileZZZZZZZZZZZZ' where id = (select t2 from ids);
-- ครูเห็นรหัสรูปของเพื่อนครู (ใช้แสดงรูปในรายชื่อ)
do $$ begin
  assert (select photo_file_id from public.staff where id = (select t1 from ids)) = 'fileBBBBBBBBBBBB';
  assert (select photo_file_id from public.staff where id = (select t2 from ids)) is null, 'แก้ตารางตรงต้องไม่มีผล';
end $$;

-- ผู้ดูแลเปลี่ยน/ลบรูปแทนครูได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ begin
  assert public.set_staff_photo((select t2 from ids), 'fileDDDDDDDDDDDD') is null;
  assert public.set_staff_photo((select t1 from ids), null) = 'fileBBBBBBBBBBBB', 'ลบรูปคืนรหัสเดิม';
  assert (select photo_updated_at from public.staff where id = (select t1 from ids)) is null;
end $$;
-- การเปลี่ยนแปลงบันทึกในประวัติ
do $$ begin
  assert (select count(*) from public.audit_log where table_name = 'staff' and new_data ? 'photo_file_id') >= 3, 'บันทึกประวัติการเปลี่ยนรูป';
end $$;

-- ผู้ไม่เข้าสู่ระบบเรียกไม่ได้
reset role;
set role anon;
do $$ begin
  perform public.set_staff_photo('00000000-0000-0000-0000-000000000001', 'fileEEEEEEEEEEEE');
  raise exception 'anon ต้องเรียกไม่ได้';
exception when insufficient_privilege then null; end $$;
