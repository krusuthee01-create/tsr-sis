-- ทดสอบระบบประเมินครูอัตราจ้าง (ข้อมูลสมมติทั้งหมด)
-- สิทธิ์: ครูเห็นของตนเอง (ไม่เห็นคะแนนกรรมการ เห็นผลหลังประกาศ) · กรรมการเห็นเฉพาะที่ได้รับมอบหมาย · ผู้ดูแลเห็นทั้งหมด
\set ON_ERROR_STOP 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'director@example.com', '{"full_name":"ผู้อำนวยการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'admin@example.com', '{"full_name":"ผู้ดูแล ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e1', 'com1@example.com', '{"full_name":"กรรมการหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'com2@example.com', '{"full_name":"กรรมการสอง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e3', 'com3@example.com', '{"full_name":"กรรมการสาม ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a1', 'temp1@example.com', '{"full_name":"อัตราจ้างหนึ่ง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'temp2@example.com', '{"full_name":"พี่เลี้ยงสอง ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000f1', 'other@example.com', '{"full_name":"ครูอื่น ทดสอบ"}');
create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p::text, false); perform set_config('role', 'authenticated', false); end $$;
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;
update public.staff set approved = true, active = true, position = 'ครู';
update public.staff set saraban_role = 'director' where email = 'director@example.com';
update public.staff set roles = array['admin'] where email = 'admin@example.com';
update public.staff set position = 'ครูอัตราจ้าง' where email = 'temp1@example.com';
update public.staff set position = 'ครูพี่เลี้ยงเด็กพิการ' where email = 'temp2@example.com';

-- แบบตั้งต้นถูกต้อง รวม 100
do $$ begin
  perform public.ct_check_form((select form from public.ct_form_template where id = 1));
  if (select sum((i->>'weight')::numeric) from public.ct_form_template t, jsonb_array_elements(t.form->'domains') d, jsonb_array_elements(d->'items') i) <> 100
    then raise exception 'แบบตั้งต้นต้องรวม 100'; end if;
end $$;
do $$ begin
  perform public.ct_check_form('{"domains":[{"key":"d1","title":"ด้าน","items":[{"key":"a","title":"ข้อ","weight":99}]}]}');
  raise exception 'น้ำหนักรวม 99 ต้องถูกปฏิเสธ';
exception when invalid_parameter_value then null; end $$;

-- ครูสร้างรอบไม่ได้ · เขียนตารางตรงไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  perform public.ct_save_round('{"year":2569,"title":"รอบทดสอบ","start_date":"2026-05-16","end_date":"2027-03-31"}');
  raise exception 'ครูต้องสร้างรอบไม่ได้';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.ct_rounds (year, title, start_date, end_date, form) values (2569, 'x', '2026-05-16', '2027-03-31', '{}');
  raise exception 'ต้องเขียนตารางตรงไม่ได้';
exception when insufficient_privilege then null; end $$;

-- ผู้ดูแลสร้างรอบ เติมรายชื่อ ตั้งกรรมการ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
create temp table ids as select public.ct_save_round('{"year":2569,"title":"รอบทดสอบ","start_date":"2026-05-16","end_date":"2027-03-31","self_due":"2027-02-28"}') as rid;
grant select on ids to authenticated;
do $$ begin
  if public.ct_seed_members((select rid from ids)) <> 2 then raise exception 'ต้องเติมรายชื่อ 2 คน'; end if;
  perform public.ct_save_committee((select rid from ids), pg_temp.sid('temp1@example.com'),
    array[pg_temp.sid('com1@example.com'), pg_temp.sid('com2@example.com')]);
end $$;
do $$ begin
  perform public.ct_save_committee((select rid from ids), pg_temp.sid('temp1@example.com'), array[pg_temp.sid('temp1@example.com')]);
  raise exception 'ตั้งตนเองเป็นกรรมการไม่ได้';
exception when invalid_parameter_value then null; end $$;

-- ประเมินตนเองตอนรอบยังเป็นร่างไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  perform public.ct_save_self((select rid from ids), '{"items":{"d1_1":4}}', false);
  raise exception 'รอบร่างต้องประเมินตนเองไม่ได้';
exception when object_not_in_prerequisite_state then null; end $$;

-- รอบร่าง: กรรมการยังไม่เห็นเมนู
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$ begin
  if public.ct_involved() then raise exception 'รอบร่าง: กรรมการต้องยังไม่เกี่ยวข้อง'; end if;
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select public.ct_set_round_status((select rid from ids), 'open');

-- ร่างไม่ครบได้ · ส่งไม่ครบไม่ได้ · ส่งครบได้ · แก้หลังส่งไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.ct_save_self((select rid from ids), '{"items":{"d1_1":4},"notes":{"d1_1":"สอนตามแผน"}}', false);
do $$ begin
  perform public.ct_save_self((select rid from ids), '{"items":{"d1_1":4}}', true);
  raise exception 'ส่งไม่ครบต้องถูกปฏิเสธ';
exception when invalid_parameter_value then null; end $$;
do $$ declare v jsonb; begin
  select jsonb_object_agg(i->>'key', 4) into v from public.ct_rounds r, jsonb_array_elements(r.form->'domains') d, jsonb_array_elements(d->'items') i
   where r.id = (select rid from ids);
  perform public.ct_save_self((select rid from ids), jsonb_build_object('items', v, 'summary', 'สรุปสมมติ'), true);
end $$;
do $$ begin
  perform public.ct_save_self((select rid from ids), '{"items":{"d1_1":5}}', false);
  raise exception 'แก้หลังส่งไม่ได้';
exception when object_not_in_prerequisite_state then null; end $$;
do $$ begin
  if (select count(*) from public.ct_members) <> 1 then raise exception 'ครูต้องเห็นเฉพาะแถวของตนเอง'; end if;
end $$;

-- ผู้ดูแลส่งคืน → ครูแก้ได้ แล้วส่งใหม่
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select public.ct_return_self((select rid from ids), pg_temp.sid('temp1@example.com'), 'แนบหลักฐานเพิ่ม');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ declare v jsonb; begin
  select jsonb_object_agg(i->>'key', 4) into v from public.ct_rounds r, jsonb_array_elements(r.form->'domains') d, jsonb_array_elements(d->'items') i
   where r.id = (select rid from ids);
  perform public.ct_save_self((select rid from ids), jsonb_build_object('items', v), true);
end $$;

-- ครูอื่นไม่เห็นอะไร
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
do $$ begin
  if (select count(*) from public.ct_members) + (select count(*) from public.ct_committees) <> 0 then raise exception 'ครูอื่นต้องไม่เห็นข้อมูล'; end if;
  if public.ct_involved() then raise exception 'ครูอื่นต้องไม่เกี่ยวข้อง'; end if;
end $$;
do $$ begin
  perform public.ct_evidence((select rid from ids), pg_temp.sid('temp1@example.com'));
  raise exception 'ครูอื่นดูหลักฐานไม่ได้';
exception when insufficient_privilege then null; end $$;

-- กรรมการให้คะแนน
create function pg_temp.all_levels(p int) returns jsonb language sql as $$
  select jsonb_object_agg(i->>'key', p) from public.ct_rounds r, jsonb_array_elements(r.form->'domains') d, jsonb_array_elements(d->'items') i
   where r.id = (select rid from ids) $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$ begin
  if not public.ct_involved() then raise exception 'กรรมการต้องเกี่ยวข้อง'; end if;
  if public.ct_save_score((select rid from ids), pg_temp.sid('temp1@example.com'), pg_temp.all_levels(5), 'ดีมาก') <> 100 then raise exception 'ระดับ 5 ทุกข้อ = 100'; end if;
  if (public.ct_evidence((select rid from ids), pg_temp.sid('temp1@example.com')) ?& array['plans','training_hours','plc_hours','achievements','supervision','worklogs']) is not true
    then raise exception 'หลักฐานต้องมีครบทุกคีย์'; end if;
end $$;
do $$ begin
  perform public.ct_save_score((select rid from ids), pg_temp.sid('temp2@example.com'), pg_temp.all_levels(5), null);
  raise exception 'ให้คะแนนคนที่ไม่ได้รับมอบหมายไม่ได้';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.ct_save_score((select rid from ids), pg_temp.sid('temp1@example.com'), '{"d1_1":5}', null);
  raise exception 'ให้คะแนนไม่ครบไม่ได้';
exception when invalid_parameter_value then null; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select public.ct_save_score((select rid from ids), pg_temp.sid('temp1@example.com'), pg_temp.all_levels(4), null);
do $$ begin
  if (select count(*) from public.ct_scores) <> 1 then raise exception 'กรรมการเห็นเฉพาะคะแนนของตน'; end if;
end $$;

-- แก้แบบประเมินหลังมีคะแนนไม่ได้
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ begin
  perform public.ct_save_form((select rid from ids), (select form from public.ct_form_template where id = 1));
  raise exception 'แก้แบบหลังมีคะแนนไม่ได้';
exception when object_not_in_prerequisite_state then null; end $$;

-- เปลี่ยนกรรมการ slot 2 → คะแนนเดิมของ slot 2 หาย
select public.ct_save_committee((select rid from ids), pg_temp.sid('temp1@example.com'),
  array[pg_temp.sid('com1@example.com'), pg_temp.sid('com3@example.com')]);
do $$ begin
  if exists (select 1 from public.ct_scores where slot = 2) then raise exception 'คะแนนของกรรมการเดิมต้องถูกลบ'; end if;
  if (select count(*) from public.ct_scores where slot = 1) <> 1 then raise exception 'คะแนน slot 1 ต้องคงอยู่'; end if;
end $$;

-- ประกาศขณะยังให้คะแนนไม่ครบ / ไม่มีกรรมการ ไม่ได้
do $$ begin
  perform public.ct_publish((select rid from ids), pg_temp.sid('temp1@example.com'), 'renew', null);
  raise exception 'ประกาศขณะคะแนนไม่ครบไม่ได้';
exception when object_not_in_prerequisite_state then null; end $$;
do $$ begin
  perform public.ct_publish((select rid from ids), pg_temp.sid('temp2@example.com'), 'renew', null);
  raise exception 'ประกาศเมื่อไม่มีกรรมการไม่ได้';
exception when object_not_in_prerequisite_state then null; end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e3');
select public.ct_save_score((select rid from ids), pg_temp.sid('temp1@example.com'), pg_temp.all_levels(4), null);

-- ครูยังไม่เห็นผลก่อนประกาศ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  if (select count(*) from public.ct_results) <> 0 then raise exception 'ยังไม่ประกาศต้องไม่เห็นผล'; end if;
end $$;

-- ผอ. ประกาศ: (100 + 80) / 2 = 90 ดีเยี่ยม
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.ct_publish((select rid from ids), pg_temp.sid('temp1@example.com'), 'renew', 'ปฏิบัติงานดี');
do $$ begin
  if (select avg::text || '|' || level from public.ct_results) <> '90.00|ดีเยี่ยม' then raise exception 'ค่าเฉลี่ย/ระดับไม่ถูกต้อง'; end if;
end $$;
do $$ begin
  perform public.ct_save_score((select rid from ids), pg_temp.sid('temp1@example.com'), pg_temp.all_levels(3), null);
  raise exception 'แก้คะแนนหลังประกาศไม่ได้';
exception when insufficient_privilege or object_not_in_prerequisite_state then null; end $$;

-- ครูเห็นผล ไม่เห็นคะแนนรายกรรมการ รับทราบ
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  if (select count(*) from public.ct_results) <> 1 then raise exception 'ครูต้องเห็นผลหลังประกาศ'; end if;
  if (select count(*) from public.ct_scores) <> 0 then raise exception 'ครูต้องไม่เห็นคะแนนรายกรรมการ'; end if;
end $$;
select public.ct_acknowledge((select rid from ids), 'รับทราบ');

-- ยกเลิกประกาศแล้วประกาศใหม่ → ต้องรับทราบใหม่
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.ct_unpublish((select rid from ids), pg_temp.sid('temp1@example.com'));
select public.ct_publish((select rid from ids), pg_temp.sid('temp1@example.com'), 'renew_develop', null);
do $$ begin
  if (select acknowledged_at from public.ct_results) is not null then raise exception 'ประกาศใหม่ต้องล้างการรับทราบ'; end if;
end $$;

reset role;
do $$ begin
  if (select count(*) from public.audit_log where table_name = 'contract_eval') < 5 then raise exception 'ต้องบันทึกประวัติ'; end if;
end $$;

-- ผู้ไม่เข้าสู่ระบบ
select set_config('role', 'anon', false), set_config('request.jwt.claim.sub', '', false);
do $$ begin
  perform count(*) from public.ct_results;
  raise exception 'anon ต้องอ่านตารางไม่ได้';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform public.ct_evidence((select rid from ids), '00000000-0000-0000-0000-000000000000');
  raise exception 'anon ต้องเรียกฟังก์ชันไม่ได้';
exception when insufficient_privilege then null; end $$;
reset role;
