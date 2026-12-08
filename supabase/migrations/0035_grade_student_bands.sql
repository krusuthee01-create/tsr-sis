-- สรุปผลการเรียนรายคน: จัดนักเรียนตามเกรดเฉลี่ย (GPA) แทนการนับผลการเรียนรายวิชา
-- GPA ถ่วงน้ำหนักด้วยชั่วโมง ไม่นับ ร/มส ตัดทศนิยม 2 ตำแหน่ง (แบบโปรแกรม ปพ.5 และ gpa() ใน pp5-grades.ts)
-- แถวที่ learning_area เป็น null = ทุกกลุ่มสาระของห้อง · ช่วง: b4 = 4.00, b35 = 3.50–3.99 ... b0 = ต่ำกว่า 1.00
-- security invoker: เห็นเฉพาะห้องที่ RLS ของ grade_results อนุญาต
drop function if exists public.grade_student_counts(integer, smallint);

create or replace function public.grade_student_bands(p_year integer, p_term smallint)
returns table (classroom_id integer, learning_area text, students integer, with_gpa integer,
  b4 integer, b35 integer, b3 integer, b25 integer, b2 integer, b15 integer, b1 integer, b0 integer,
  failing integer, gpa_sum numeric)
language sql stable set search_path = public as $$
  with g as (
    select g.classroom_id, g.student_id, coalesce(s.learning_area, 'อื่น ๆ') as area, g.grade,
      case when g.grade_point is not null and s.hours_per_year > 0 then s.hours_per_year end as w, g.grade_point
    from grade_results g join subjects s on s.id = g.subject_id
    where g.year = p_year and g.term = p_term
  ), per as (
    select classroom_id, student_id, area,
      trunc(sum(grade_point * w) / nullif(sum(w), 0) + 0.0000001, 2) as gpa,
      bool_or(grade in ('0', 'ร', 'มส')) as failing
    from g group by grouping sets ((classroom_id, student_id, area), (classroom_id, student_id))
  )
  select classroom_id, area, count(*)::int, count(gpa)::int,
    count(*) filter (where gpa >= 4)::int, count(*) filter (where gpa >= 3.5 and gpa < 4)::int,
    count(*) filter (where gpa >= 3 and gpa < 3.5)::int, count(*) filter (where gpa >= 2.5 and gpa < 3)::int,
    count(*) filter (where gpa >= 2 and gpa < 2.5)::int, count(*) filter (where gpa >= 1.5 and gpa < 2)::int,
    count(*) filter (where gpa >= 1 and gpa < 1.5)::int, count(*) filter (where gpa < 1)::int,
    count(*) filter (where failing)::int, coalesce(sum(gpa), 0)
  from per group by classroom_id, area
$$;
revoke all on function public.grade_student_bands(integer, smallint) from public, anon;
grant execute on function public.grade_student_bands(integer, smallint) to authenticated, service_role;
