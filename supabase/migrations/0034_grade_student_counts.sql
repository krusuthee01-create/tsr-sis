-- จำนวนนักเรียน (ไม่ซ้ำคน) ที่มีผลการเรียน แยกห้องและกลุ่มสาระ
-- ใช้คู่กับ grade_distribution ซึ่งนับเป็นจำนวนผลการเรียน (นักเรียน × รายวิชา)
-- แถวที่ learning_area เป็น null = รวมทุกกลุ่มสาระของห้องนั้น
-- security invoker: เห็นเฉพาะห้องที่ RLS ของ grade_results อนุญาต เหมือน grade_distribution
create or replace function public.grade_student_counts(p_year integer, p_term smallint)
returns table (classroom_id integer, learning_area text, students integer)
language sql stable set search_path = public as $$
  select g.classroom_id, a.area, count(distinct g.student_id)::int
  from grade_results g join subjects s on s.id = g.subject_id
  cross join lateral (select coalesce(s.learning_area, 'อื่น ๆ') as area) a
  where g.year = p_year and g.term = p_term
  group by grouping sets ((g.classroom_id, a.area), (g.classroom_id))
$$;
revoke all on function public.grade_student_counts(integer, smallint) from public, anon;
grant execute on function public.grade_student_counts(integer, smallint) to authenticated, service_role;
