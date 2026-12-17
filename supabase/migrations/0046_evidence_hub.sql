-- =====================================================================
-- แฟ้มหลักฐานกลาง: สรุปงานของครูจากทุกระบบในช่วงวันที่ ใช้ร่วมกันใน PA นิเทศ และประเมินอัตราจ้าง
-- ผู้ดูได้: เจ้าของ · ผู้บริหาร/ผู้ดูแล/วิชาการ/ผู้ประสานนิเทศ · กรรมการ PA ของครูคนนั้น
--          ผู้นิเทศของรายการที่อนุมัติแล้ว/เสร็จแล้ว · กรรมการอัตราจ้างในรอบที่ไม่ใช่ร่าง
-- ผู้ประเมินกลุ่มเดียวกันนี้อ่านงานต้นทาง (work_submissions / work_files) ได้ เพื่อเปิดหลักฐานได้จริง
-- ไม่ให้คะแนนแทนคน · บันทึกปฏิบัติงานแสดงเป็นจำนวนวันเท่านั้น · ไฟล์นี้รันซ้ำได้
-- =====================================================================

-- ครูที่ "ฉัน" เป็นผู้ประเมินอยู่ (คำนวณครั้งเดียวต่อคำสั่ง ใช้ใน RLS)
create or replace function public.evidence_reviewee_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select staff_id from pa_committees where member_staff = my_staff_id()
  union
  select staff_id from supervision_bookings where supervisor_id = my_staff_id() and status in ('confirmed', 'completed')
  union
  select c.staff_id from ct_committees c join ct_rounds r on r.id = c.round_id where c.member_staff = my_staff_id() and r.status <> 'draft'
$$;

create or replace function public.evidence_can_see(p_staff uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_staff = my_staff_id(), false) or can_view_all_work() or sup_can_view_all() or ct_is_admin()
      or p_staff in (select evidence_reviewee_ids())
$$;

-- สรุปหลักฐาน (ไม่ตรวจสิทธิ์ — เรียกผ่าน staff_evidence / ct_evidence เท่านั้น)
create or replace function public.evidence_core(p_staff uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with w as (
    select id, kind, title, status, hours, coalesce(start_date, submitted_at::date) as d
      from work_submissions
     where staff_id = p_staff and status <> 'draft'
       and kind in ('lesson_plan', 'post_teaching', 'teaching_media', 'training')
       and coalesce(start_date, submitted_at::date) between p_from and p_to
  ), k as (
    select kind, jsonb_build_object('submitted', count(*), 'approved', count(*) filter (where status = 'approved'),
                                    'returned', count(*) filter (where status = 'returned')) as j
      from w group by kind
  ), p as (
    select r.title, r.act_date, r.hours from plc_records r join plc_members m on m.plc_id = r.id
     where m.staff_id = p_staff and r.status <> 'draft' and r.act_date between p_from and p_to
  ), a as (
    select distinct a.id, a.title, a.award_date from achievements a join achievement_people ap on ap.achievement_id = a.id
     where ap.staff_id = p_staff and a.status = 'verified' and a.award_date between p_from and p_to
  )
  select jsonb_build_object(
    'lesson_plan', coalesce((select j from k where kind = 'lesson_plan'), '{"submitted":0,"approved":0,"returned":0}'),
    'post_teaching', coalesce((select j from k where kind = 'post_teaching'), '{"submitted":0,"approved":0,"returned":0}'),
    'teaching_media', coalesce((select j from k where kind = 'teaching_media'), '{"submitted":0,"approved":0,"returned":0}'),
    'training', (select jsonb_build_object('count', count(*), 'hours', coalesce(sum(hours), 0)) from w where kind = 'training' and status = 'approved'),
    'plc', (select jsonb_build_object('count', count(*), 'hours', coalesce(sum(hours), 0)) from p),
    'achievements', (select count(*) from a),
    'supervision', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'date', b.obs_date,
                        'percent', coalesce(e.percent, case when e.max_score > 0 then round(e.raw_score * 100.0 / e.max_score) end),
                        'rating', e.rating) order by b.obs_date), '[]')
                      from supervision_bookings b join supervision_evaluations e on e.booking_id = b.id
                     where b.staff_id = p_staff and e.status = 'published' and b.obs_date between p_from and p_to),
    'worklogs', (select count(distinct log_date) from work_logs where staff_id = p_staff and log_date between p_from and p_to),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'title', title, 'date', d, 'status', status) order by d desc), '[]')
                from (select * from w order by d desc limit 100) x),
    'plc_items', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'date', act_date, 'hours', hours) order by act_date desc), '[]')
                    from (select * from p order by act_date desc limit 50) x),
    'achievement_items', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'date', award_date) order by award_date desc), '[]')
                            from (select * from a order by award_date desc limit 50) x)
  )
$$;

create or replace function public.staff_evidence(p_staff uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_staff is null or not evidence_can_see(p_staff) then
    raise exception 'ไม่มีสิทธิ์ดูหลักฐานของบุคลากรท่านนี้' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'ช่วงวันที่ไม่ถูกต้อง' using errcode = '22023'; end if;
  return evidence_core(p_staff, p_from, p_to);
end $$;

-- อัตราจ้าง: คงรูปแบบผลลัพธ์เดิม แต่คำนวณจากฟังก์ชันกลาง
create or replace function public.ct_evidence(p_round uuid, p_staff uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d1 date; d2 date; e jsonb;
begin
  if not (p_staff = my_staff_id() or ct_is_admin() or ct_is_committee(p_round, p_staff)) then
    raise exception 'ไม่มีสิทธิ์ดูหลักฐานของบุคลากรท่านนี้' using errcode = '42501';
  end if;
  select start_date, end_date into d1, d2 from ct_rounds where id = p_round;
  if d1 is null then raise exception 'ไม่พบรอบการประเมิน' using errcode = '22023'; end if;
  e := evidence_core(p_staff, d1, d2);
  return jsonb_build_object(
    'plans', jsonb_build_object(
      'submitted', (e #>> '{lesson_plan,submitted}')::int + (e #>> '{post_teaching,submitted}')::int,
      'approved', (e #>> '{lesson_plan,approved}')::int + (e #>> '{post_teaching,approved}')::int,
      'returned', (e #>> '{lesson_plan,returned}')::int + (e #>> '{post_teaching,returned}')::int),
    'training_hours', e #> '{training,hours}',
    'plc_hours', e #> '{plc,hours}',
    'achievements', e -> 'achievements',
    'supervision', e -> 'supervision',
    'worklogs', e -> 'worklogs');
end $$;

-- นิเทศ: แผนที่ผูกไว้ + งานของครูในปี/ภาคเรียนเดียวกับการนิเทศ
create or replace function public.sup_work_evidence(p_booking uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b supervision_bookings;
begin
  select * into b from supervision_bookings where id = p_booking;
  if not found then raise exception 'ไม่พบรายการนิเทศ' using errcode = '22023'; end if;
  if not (b.staff_id = my_staff_id() or sup_can_view_all()
          or (b.supervisor_id = my_staff_id() and b.status in ('confirmed', 'completed'))) then
    raise exception 'ไม่มีสิทธิ์ดูงานของครูท่านนี้' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'plan', (select jsonb_build_object('id', id, 'title', title, 'status', status) from work_submissions where id = b.plan_work_id),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'title', title, 'date', submitted_at::date, 'status', status)
                                        order by submitted_at desc), '[]')
                from (select * from work_submissions
                       where staff_id = b.staff_id and year = b.year and term = b.term and status <> 'draft'
                         and kind in ('lesson_plan', 'post_teaching', 'teaching_media')
                       order by submitted_at desc nulls last limit 30) x));
end $$;

-- ผู้ประเมินอ่านงานต้นทางของครูที่ตนประเมินได้
drop policy if exists work_submissions_read on public.work_submissions;
create policy work_submissions_read on public.work_submissions for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.can_view_all_work())
         or staff_id in (select public.evidence_reviewee_ids()));
drop policy if exists work_files_read on public.work_files;
create policy work_files_read on public.work_files for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.can_view_all_work())
         or staff_id in (select public.evidence_reviewee_ids()));

revoke execute on function public.evidence_core(uuid, date, date) from public, anon, authenticated;
grant execute on function public.evidence_core(uuid, date, date) to service_role;
revoke execute on function public.evidence_reviewee_ids() from public, anon;
revoke execute on function public.evidence_can_see(uuid) from public, anon;
revoke execute on function public.staff_evidence(uuid, date, date) from public, anon;
revoke execute on function public.sup_work_evidence(uuid) from public, anon;
grant execute on function public.evidence_reviewee_ids() to authenticated;
grant execute on function public.evidence_can_see(uuid) to authenticated;
grant execute on function public.staff_evidence(uuid, date, date) to authenticated;
grant execute on function public.sup_work_evidence(uuid) to authenticated;
