-- =====================================================================
-- เร่งความเร็วการตรวจสิทธิ์ (RLS) — สิทธิ์เหมือนเดิมทุกประการ
-- เดิม: policy เรียกฟังก์ชันตรวจสิทธิ์ "ทุกแถว" (เช่น เช็กชื่อ 475 แถว = 300 ms)
-- ใหม่: คำนวณรายการห้อง/นักเรียน/หนังสือที่ผู้ใช้มีสิทธิ์ "ครั้งเดียวต่อคำสั่ง" ผ่าน (select ...)
--       แล้วเทียบด้วย = any((select f())::type[]) ซึ่ง Postgres ทำเป็น InitPlan ไม่เรียกซ้ำรายแถว
-- ไฟล์นี้รันซ้ำได้ · ถ้ารันไฟล์ migration เก่าซ้ำ (ซึ่งสร้าง policy แบบเดิม) ให้รันไฟล์นี้ตามอีกครั้ง
-- =====================================================================

-- ห้องที่เป็นครูประจำชั้น (รวม/ไม่รวมครูผู้ช่วย)
create or replace function public.my_homeroom_classrooms(p_include_assistant boolean default true) returns integer[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct h.classroom_id), '{}') from homeroom_assignments h
  where h.staff_id = my_staff_id() and (p_include_assistant or h.kind = 'homeroom')
$$;

-- ห้องที่สอน
create or replace function public.my_teaching_classrooms() returns integer[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct t.classroom_id), '{}') from teaching_assignments t where t.staff_id = my_staff_id()
$$;

-- คู่ ห้อง:วิชา ที่สอน
create or replace function public.my_teaching_keys() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct t.classroom_id || ':' || t.subject_id), '{}') from teaching_assignments t where t.staff_id = my_staff_id()
$$;

-- นักเรียนในห้องที่เป็นครูประจำชั้น (kind = homeroom ทุกปี เหมือน can_view_student_full)
create or replace function public.my_homeroom_students() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct e.student_id), '{}') from enrollments e
  join homeroom_assignments h on h.classroom_id = e.classroom_id and h.kind = 'homeroom'
  where h.staff_id = my_staff_id()
$$;

-- หนังสือรับที่เห็นได้ (เงื่อนไขเดียวกับ can_view_book)
create or replace function public.my_visible_books() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(b.id), '{}') from saraban_books b
  where b.deleted_at is null and my_staff_id() is not null and (
    saraban_role() in ('director', 'clerk')
    or (saraban_role() = 'head' and not b.secret)
    or b.created_by = my_staff_id()
    or b.current_holder = my_staff_id()
    or exists (select 1 from saraban_recipients r where r.book_id = b.id and r.staff_id = my_staff_id()))
$$;

-- หนังสือส่งที่เห็นได้ (เงื่อนไขเดียวกับ can_view_out)
create or replace function public.my_visible_outs() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(o.id), '{}') from saraban_outgoing o
  where my_staff_id() is not null and (
    saraban_role() in ('director', 'clerk') or o.requested_by = my_staff_id() or (o.deleted_at is null and not o.secret))
$$;

-- งานที่รับผิดชอบ
create or replace function public.my_task_ids() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(task_id), '{}') from task_assignees where staff_id = my_staff_id()
$$;

-- ---------------------------------------------------------------------
-- policy ใหม่ (สิทธิ์เท่าเดิม)
-- ---------------------------------------------------------------------
-- can_view_classroom: admin/executive/guidance/health หรือครูประจำชั้น (รวมผู้ช่วย) หรือครูที่สอนห้องนั้น
do $$
declare t text;
begin
  foreach t in array array['attendance_daily', 'health_daily', 'attendance_subject', 'pp5_attendance_terms'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format($p$create policy %I on public.%I for select to authenticated using (
      (select public.has_any_role(array['admin','executive','guidance','health']))
      or classroom_id = any ((select public.my_homeroom_classrooms(true))::integer[])
      or classroom_id = any ((select public.my_teaching_classrooms())::integer[]))$p$, t || '_read', t);
  end loop;
end $$;

-- can_view_care
drop policy if exists measurements_read on public.measurements;
create policy measurements_read on public.measurements for select to authenticated using (
  (select public.has_any_role(array['admin','executive','health','guidance']))
  or classroom_id = any ((select public.my_homeroom_classrooms(true))::integer[]));

-- can_view_sensitive
drop policy if exists home_visits_read on public.home_visits;
create policy home_visits_read on public.home_visits for select to authenticated using (
  (select public.has_any_role(array['admin','executive','guidance'])) or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[]));
drop policy if exists sdq_read on public.sdq_results;
create policy sdq_read on public.sdq_results for select to authenticated using (
  (select public.has_any_role(array['admin','executive','guidance'])) or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[]));
drop policy if exists eq_read on public.eq_results;
create policy eq_read on public.eq_results for select to authenticated using (
  (select public.has_any_role(array['admin','executive','guidance'])) or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[]));
drop policy if exists screenings_read on public.screenings;
create policy screenings_read on public.screenings for select to authenticated using (
  (select public.has_any_role(array['admin','executive','guidance'])) or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[]));
drop policy if exists interventions_read on public.interventions;
create policy interventions_read on public.interventions for select to authenticated using (
  (select public.has_any_role(array['admin','executive','guidance'])) or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[]));

-- can_view_grades (มีวิชา): ผู้บริหาร/วิชาการ ครูประจำชั้น (ไม่รวมผู้ช่วย) หรือครูที่สอนวิชานั้นในห้องนั้น
drop policy if exists grade_results_read on public.grade_results;
create policy grade_results_read on public.grade_results for select to authenticated using (
  (select public.has_any_role(array['admin','executive','academic']))
  or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[])
  or (classroom_id || ':' || subject_id) = any ((select public.my_teaching_keys())::text[]));
drop policy if exists grade_units_read on public.grade_units;
create policy grade_units_read on public.grade_units for select to authenticated using (
  (select public.has_any_role(array['admin','executive','academic']))
  or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[])
  or (classroom_id || ':' || subject_id) = any ((select public.my_teaching_keys())::text[]));
-- can_view_grades (ไม่ระบุวิชา)
drop policy if exists student_assessments_read on public.student_assessments;
create policy student_assessments_read on public.student_assessments for select to authenticated using (
  (select public.has_any_role(array['admin','executive','academic'])) or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[]));
drop policy if exists grade_imports_read on public.grade_imports;
create policy grade_imports_read on public.grade_imports for select to authenticated using (
  (select public.has_any_role(array['admin','executive','academic'])) or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[]));
drop policy if exists kg_development_read on public.kg_development;
create policy kg_development_read on public.kg_development for select to authenticated using (
  (select public.has_any_role(array['admin','executive','academic'])) or classroom_id = any ((select public.my_homeroom_classrooms(false))::integer[]));

-- can_view_student_full
drop policy if exists students_read on public.students;
create policy students_read on public.students for select to authenticated using (
  (select public.has_any_role(array['admin','executive','guidance'])) or id = any ((select public.my_homeroom_students())::uuid[]));
drop policy if exists status_history_read on public.student_status_history;
create policy status_history_read on public.student_status_history for select to authenticated using (
  (select public.has_any_role(array['admin','executive','guidance'])) or student_id = any ((select public.my_homeroom_students())::uuid[]));

-- สารบรรณ
drop policy if exists saraban_books_read on public.saraban_books;
create policy saraban_books_read on public.saraban_books for select to authenticated using (id = any ((select public.my_visible_books())::uuid[]));
drop policy if exists saraban_files_read on public.saraban_files;
create policy saraban_files_read on public.saraban_files for select to authenticated using (book_id = any ((select public.my_visible_books())::uuid[]));
drop policy if exists saraban_actions_read on public.saraban_actions;
create policy saraban_actions_read on public.saraban_actions for select to authenticated using (book_id = any ((select public.my_visible_books())::uuid[]));
drop policy if exists saraban_recipients_read on public.saraban_recipients;
create policy saraban_recipients_read on public.saraban_recipients for select to authenticated using (book_id = any ((select public.my_visible_books())::uuid[]));
drop policy if exists saraban_outgoing_read on public.saraban_outgoing;
create policy saraban_outgoing_read on public.saraban_outgoing for select to authenticated using (id = any ((select public.my_visible_outs())::uuid[]));
drop policy if exists saraban_out_files_read on public.saraban_out_files;
create policy saraban_out_files_read on public.saraban_out_files for select to authenticated using (out_id = any ((select public.my_visible_outs())::uuid[]));
drop policy if exists saraban_presets_write on public.saraban_presets;
create policy saraban_presets_write on public.saraban_presets for all to authenticated
  using ((select public.saraban_role()) in ('director', 'clerk')) with check ((select public.saraban_role()) in ('director', 'clerk'));
drop policy if exists push_subscriptions_owner on public.push_subscriptions;
create policy push_subscriptions_owner on public.push_subscriptions for all to authenticated
  using (staff_id = (select public.my_staff_id())) with check (staff_id = (select public.my_staff_id()));

-- ติดตามงาน ปฏิทิน บันทึกการปฏิบัติงาน
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated using ((select public.is_director()) or id = any ((select public.my_task_ids())::uuid[]));
drop policy if exists task_assignees_read on public.task_assignees;
create policy task_assignees_read on public.task_assignees for select to authenticated using ((select public.is_director()) or task_id = any ((select public.my_task_ids())::uuid[]));
drop policy if exists task_updates_read on public.task_updates;
create policy task_updates_read on public.task_updates for select to authenticated using ((select public.is_director()) or task_id = any ((select public.my_task_ids())::uuid[]));
drop policy if exists calendar_read on public.calendar_events;
create policy calendar_read on public.calendar_events for select to authenticated using ((select public.my_staff_id()) is not null);
drop policy if exists calendar_write on public.calendar_events;
create policy calendar_write on public.calendar_events for all to authenticated
  using ((select public.saraban_role()) in ('director', 'clerk')) with check ((select public.saraban_role()) in ('director', 'clerk'));
drop policy if exists work_logs_read on public.work_logs;
create policy work_logs_read on public.work_logs for select to authenticated using (staff_id = (select public.my_staff_id()) or (select public.is_director()));
drop policy if exists work_logs_write on public.work_logs;
create policy work_logs_write on public.work_logs for all to authenticated
  using (staff_id = (select public.my_staff_id())) with check (staff_id = (select public.my_staff_id()));

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
