-- คลังแผนการจัดการเรียนรู้/บันทึกหลังสอน (บุคลากร) + แดชบอร์ดสารสนเทศ (สาธารณะ)
-- ใช้ข้อมูลส่งงานเดิม (work_submissions kind lesson_plan / post_teaching) นับเฉพาะงานที่อนุมัติแล้ว
-- lesson_stats: ผู้ไม่เข้าสู่ระบบเรียกได้ คืนเฉพาะตัวเลขรวม (ไม่มีชื่อครู ชื่อแผน หรือไฟล์)
-- lesson_library: บุคลากรเท่านั้น คืนรายการงานที่อนุมัติแล้วของทุกคน (ไม่คืนคำติชมของผู้ตรวจ)

create index if not exists work_submissions_approved_lesson_idx on public.work_submissions (year, term)
  where status = 'approved' and kind in ('lesson_plan', 'post_teaching');

create or replace function public.lesson_stats(p_year integer default null, p_term integer default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_year integer := p_year;
  v jsonb;
begin
  if p_term is not null and p_term not in (1, 2) then
    raise exception 'ภาคเรียนต้องเป็น 1 หรือ 2' using errcode = 'invalid_parameter_value';
  end if;
  if v_year is null then
    select max(year) into v_year from work_submissions
     where status = 'approved' and kind in ('lesson_plan', 'post_teaching');
  end if;

  with w as (
    select kind, staff_id, coalesce(nullif(btrim(learning_area), ''), 'ไม่ระบุ') area,
           coalesce(nullif(btrim(grade_label), ''), 'ไม่ระบุ') grade
      from work_submissions
     where status = 'approved' and kind in ('lesson_plan', 'post_teaching')
       and year = v_year and (p_term is null or term = p_term)
  )
  select jsonb_build_object(
    'year', v_year,
    'term', p_term,
    'plan', (select count(*) from w where kind = 'lesson_plan'),
    'rec', (select count(*) from w where kind = 'post_teaching'),
    'teachers', (select count(distinct staff_id) from w),
    'areas', coalesce((select jsonb_agg(jsonb_build_object('name', area, 'plan', p, 'rec', r) order by p desc, area)
                         from (select area, count(*) filter (where kind = 'lesson_plan') p,
                                      count(*) filter (where kind = 'post_teaching') r from w group by area) a), '[]'),
    'grades', coalesce((select jsonb_agg(jsonb_build_object('name', grade, 'plan', p, 'rec', r) order by grade)
                          from (select grade, count(*) filter (where kind = 'lesson_plan') p,
                                       count(*) filter (where kind = 'post_teaching') r from w group by grade) g), '[]'),
    'periods', coalesce((select jsonb_agg(jsonb_build_object('year', year, 'term', term) order by year desc, term desc)
                           from (select distinct year, term from work_submissions
                                  where status = 'approved' and kind in ('lesson_plan', 'post_teaching')) t), '[]'),
    'updated_at', (select max(coalesce(reviewed_at, updated_at)) from work_submissions
                    where status = 'approved' and kind in ('lesson_plan', 'post_teaching'))
  ) into v;
  return v;
end $$;
revoke all on function public.lesson_stats(integer, integer) from public;
grant execute on function public.lesson_stats(integer, integer) to anon, authenticated;

create or replace function public.lesson_library(p_year integer default null, p_term integer default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_year integer := p_year;
begin
  if not coalesce(is_staff(), false) then
    raise exception 'เฉพาะบุคลากรของโรงเรียน' using errcode = 'insufficient_privilege';
  end if;
  if p_term is not null and p_term not in (1, 2) then
    raise exception 'ภาคเรียนต้องเป็น 1 หรือ 2' using errcode = 'invalid_parameter_value';
  end if;
  if v_year is null then
    select max(year) into v_year from work_submissions
     where status = 'approved' and kind in ('lesson_plan', 'post_teaching');
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', w.id, 'kind', w.kind, 'year', w.year, 'term', w.term,
             'learning_area', w.learning_area, 'subject_code', w.subject_code, 'title', w.title,
             'grade_label', w.grade_label, 'reviewed_at', w.reviewed_at,
             'staff', jsonb_build_object('id', s.id, 'prefix', s.prefix, 'first_name', s.first_name,
                                         'last_name', s.last_name, 'photo_file_id', s.photo_file_id),
             'staff_name', btrim(concat(s.prefix, s.first_name, ' ', s.last_name)),
             'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name) order by f.created_at)
                                  from work_files f where f.submission_id = w.id), '[]'))
           order by w.reviewed_at desc nulls last, w.title)
      from work_submissions w join staff s on s.id = w.staff_id
     where w.status = 'approved' and w.kind in ('lesson_plan', 'post_teaching')
       and w.year = v_year and (p_term is null or w.term = p_term)), '[]');
end $$;
revoke all on function public.lesson_library(integer, integer) from public, anon;
grant execute on function public.lesson_library(integer, integer) to authenticated;

-- ไฟล์ของแผน/บันทึกหลังสอนที่อนุมัติแล้ว: บุคลากรทุกคนเปิดได้ (ผ่าน /work/api/file เดิม)
create or replace function public.lesson_file_shared(p_submission uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from work_submissions
                  where id = p_submission and status = 'approved' and kind in ('lesson_plan', 'post_teaching'))
$$;
revoke all on function public.lesson_file_shared(uuid) from public, anon;
grant execute on function public.lesson_file_shared(uuid) to authenticated;

drop policy if exists work_files_read on public.work_files;
create policy work_files_read on public.work_files for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.can_view_all_work())
         or staff_id in (select public.evidence_reviewee_ids())
         or ((select public.is_staff()) and public.lesson_file_shared(submission_id)));
