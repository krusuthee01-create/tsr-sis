-- ทดสอบซ่อนเบอร์โทรครู (ข้อมูลสมมติ): เห็นเฉพาะเจ้าตัวและผู้ดูแลระบบ
-- ฟอร์ม/นำเข้าเดิมที่เขียน staff.phone ยังใช้ได้ แต่เบอร์ถูกย้ายไป staff_contacts ทันที ไม่ค้างในตาราง staff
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

-- ผู้ดูแลแก้เบอร์ผ่านตาราง staff แบบเดิม (ฟอร์มเดิม): เบอร์ย้ายไป staff_contacts และ staff.phone ว่าง
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
update public.staff set phone = '081-000-0001' where id = (select t1 from ids);
update public.staff set phone = '081-000-0002' where id = (select t2 from ids);
do $$ begin
  assert (select phone from public.staff where id = (select t1 from ids)) is null, 'staff.phone ต้องว่างเสมอ';
  assert (select phone from public.staff_contacts where id = (select t1 from ids)) = '081-000-0001', 'เบอร์ย้ายไป staff_contacts';
  assert (select count(*) from public.staff_contacts) = 2, 'ผู้ดูแลเห็นเบอร์ทุกคน';
end $$;
-- เพิ่มครูใหม่พร้อมเบอร์ (นำเข้าเดิม): แถวครูยังไม่มีตอนย้ายเบอร์ แต่ต้องบันทึกได้
insert into public.staff (first_name, last_name, email, phone, approved) values ('ครูสาม', 'ทดสอบ', 'teach3@example.com', '081-000-0003', true);
do $$ begin
  assert (select phone from public.staff where email = 'teach3@example.com') is null;
  assert (select c.phone from public.staff_contacts c join public.staff s on s.id = c.id where s.email = 'teach3@example.com') = '081-000-0003';
end $$;
-- ไม่ส่งเบอร์มา (แก้ช่องอื่น) เบอร์เดิมต้องไม่หาย · ส่งค่าว่างเพื่อลบเบอร์ทำผ่าน staff_contacts
update public.staff set position = 'ครูชำนาญการ' where id = (select t1 from ids);
do $$ begin assert (select phone from public.staff_contacts where id = (select t1 from ids)) = '081-000-0001', 'แก้ช่องอื่นเบอร์ต้องไม่หาย'; end $$;
update public.staff_contacts set phone = null where id = (select t2 from ids);
update public.staff_contacts set phone = '081-000-0002' where id = (select t2 from ids);
-- ประวัติการแก้ไขบันทึกที่ staff_contacts ไม่บันทึกเบอร์ในประวัติของ staff
do $$ begin
  assert (select count(*) from public.audit_log where table_name = 'staff_contacts') >= 3, 'บันทึกประวัติการแก้เบอร์';
  assert (select count(*) from public.audit_log where table_name = 'staff' and (new_data ->> 'phone') is not null) = 0, 'เบอร์ไม่ค้างในประวัติของ staff';
end $$;

-- ครูหนึ่ง: เห็นเฉพาะเบอร์ของตนเอง
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  assert (select count(*) from public.staff_contacts) = 1, 'ครูเห็นเฉพาะเบอร์ตนเอง';
  assert (select phone from public.staff_contacts where id = (select t1 from ids)) = '081-000-0001';
  assert (select count(*) from public.staff_contacts where id = (select t2 from ids)) = 0, 'ครูต้องไม่เห็นเบอร์เพื่อนครู';
  assert (select count(*) from public.staff where phone is not null) = 0, 'ไม่มีเบอร์ในตาราง staff ที่ทุกคนอ่านได้';
end $$;
-- ครูแก้เบอร์ตรงไม่ได้ (เหมือนเดิม: แก้ทะเบียนได้เฉพาะผู้ดูแล)
update public.staff_contacts set phone = '099-999-9999' where id = (select t1 from ids);
do $$ begin
  insert into public.staff_contacts (id, phone) values ((select t2 from ids), '099-999-9999');
  raise exception 'ครูต้องเพิ่มเบอร์ให้คนอื่นไม่ได้';
exception when insufficient_privilege then null; end $$;

-- ผู้ไม่เข้าสู่ระบบอ่านไม่ได้
reset role;
set role anon;
do $$ begin
  assert (select count(*) from public.staff_contacts) = 0, 'ผู้ไม่เข้าสู่ระบบต้องไม่เห็นเบอร์';
exception when insufficient_privilege then null; end $$;
reset role;
do $$ begin
  assert (select phone from public.staff_contacts where id = (select t1 from ids)) = '081-000-0001', 'ครูแก้เบอร์ตนเองตรง ๆ ต้องไม่มีผล';
end $$;
