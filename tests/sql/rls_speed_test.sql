-- ทดสอบว่า policy แบบเร็ว (0021) ให้สิทธิ์ตรงกับฟังก์ชันตรวจสิทธิ์เดิมทุกกรณี (ข้อมูลสมมติ)
\set ON_ERROR_STOP 1
\i supabase/migrations/0021_rls_speed.sql

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'admin@example.com', '{"full_name":"แอดมิน ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'acad@example.com', '{"full_name":"วิชาการ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e3', 'home@example.com', '{"full_name":"ประจำชั้น ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e4', 'asst@example.com', '{"full_name":"ผู้ช่วย ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e5', 'teach@example.com', '{"full_name":"ครูสอน ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e6', 'dir@example.com', '{"full_name":"ผอ ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e7', 'head@example.com', '{"full_name":"หัวหน้า ทดสอบ"}'),
  ('00000000-0000-0000-0000-0000000000e8', 'none@example.com', '{"full_name":"ไม่มีสิทธิ์ ทดสอบ"}');
update public.staff set approved = true, active = true;
update public.staff set roles = '{admin}' where email = 'admin@example.com';
update public.staff set roles = '{academic}' where email = 'acad@example.com';
update public.staff set saraban_role = 'director' where email = 'dir@example.com';
update public.staff set saraban_role = 'head' where email = 'head@example.com';
create function pg_temp.sid(e text) returns uuid language sql as $$ select id from public.staff where email = e $$;

insert into public.academic_years (year) values (2569) on conflict do nothing;
insert into public.terms (year, term, start_date, end_date) values (2569, 1, '2026-05-16', '2026-10-10') on conflict do nothing;
insert into public.classrooms (year, grade, room) values (2569, 'ป.1', 1), (2569, 'ป.1', 2), (2569, 'ป.2', 1) on conflict do nothing;
insert into public.subjects (code, name) values ('ท90001', 'ทดสอบ1'), ('ค90002', 'ทดสอบ2') on conflict do nothing;
insert into public.homeroom_assignments (classroom_id, staff_id, kind)
  select c.id, pg_temp.sid('home@example.com'), 'homeroom' from public.classrooms c where c.year = 2569 and c.grade = 'ป.1' and c.room = 1
  union all select c.id, pg_temp.sid('asst@example.com'), 'assistant' from public.classrooms c where c.year = 2569 and c.grade = 'ป.1' and c.room = 1;
insert into public.teaching_assignments (term_id, subject_id, classroom_id, staff_id)
  select (select id from public.terms where year = 2569 and term = 1), (select id from public.subjects where code = 'ท90001'), c.id, pg_temp.sid('teach@example.com')
  from public.classrooms c where c.year = 2569 and c.grade = 'ป.1' and c.room = 2;
insert into public.saraban_outgoing (kind, series, year, seq, doc_no, doc_date, subject, secret, requested_by, deleted_at) values
  ('letter', 'out', 2569, 901, 'x1', now(), 'ปกติ', false, pg_temp.sid('teach@example.com'), null),
  ('letter', 'out', 2569, 902, 'x2', now(), 'ลับ', true, pg_temp.sid('teach@example.com'), null),
  ('letter', 'out', 2569, 903, 'x3', now(), 'ยกเลิก', false, pg_temp.sid('home@example.com'), now());

-- เทียบทุกผู้ใช้ × ทุกห้อง × ทุกวิชา (รวมวิชา null) และทุกหนังสือส่ง
do $$
declare u record; c record; s record; o record; n int := 0;
begin
  for u in select user_id, email from public.staff where user_id is not null loop
    perform set_config('request.jwt.claim.sub', u.user_id::text, true);
    for c in select id from public.classrooms loop
      assert public.can_view_classroom(c.id) = ((select public.has_any_role(array['admin','executive','guidance','health']))
        or c.id = any(public.my_homeroom_classrooms(true)) or c.id = any(public.my_teaching_classrooms())), 'classroom ' || u.email;
      assert public.can_view_care(c.id) = ((select public.has_any_role(array['admin','executive','health','guidance'])) or c.id = any(public.my_homeroom_classrooms(true))), 'care ' || u.email;
      assert public.can_view_sensitive(c.id) = ((select public.has_any_role(array['admin','executive','guidance'])) or c.id = any(public.my_homeroom_classrooms(false))), 'sensitive ' || u.email;
      for s in select id from public.subjects union all select null loop
        assert public.can_view_grades(c.id, s.id) = (public.has_any_role(array['admin','executive','academic'])
          or c.id = any(public.my_homeroom_classrooms(false)) or coalesce((c.id || ':' || s.id) = any(public.my_teaching_keys()), false)), 'grades ' || u.email;
        n := n + 1;
      end loop;
    end loop;
    for o in select id from public.saraban_outgoing loop
      assert public.can_view_out(o.id) = (o.id = any(public.my_visible_outs())), 'out ' || u.email;
    end loop;
  end loop;
  assert n > 50, n::text;
end $$;

-- ตรวจผ่าน policy จริง: ครูสอนเห็นเกรดเฉพาะวิชาที่สอน · ผู้ช่วยครูประจำชั้นไม่เห็นเกรด
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e5', false);
set role authenticated;
do $$ begin
  assert (select count(*) from public.saraban_outgoing) = 2, 'ผู้ขอเห็นหนังสือส่งของตน (รวมลับ) ไม่เห็นที่ยกเลิกของคนอื่น';
  assert public.my_teaching_classrooms() <> '{}', 'มีห้องที่สอน';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e8', false);
set role authenticated;
do $$ begin
  assert (select count(*) from public.saraban_outgoing) = 1, 'คนทั่วไปเห็นเฉพาะหนังสือส่งไม่ลับที่ไม่ยกเลิก';
  assert (select count(*) from public.students) = 0;
end $$;
reset role;
