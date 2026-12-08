-- หน้าแรก: นักเรียนขาดเรียนติดต่อกันตั้งแต่ 3 วัน — คำนวณในฐานข้อมูลครั้งเดียว
-- เดิมหน้าเว็บดึงการเช็กชื่อ 21 วันของทุกห้อง (หลายพันแถว เกินเพดาน 1,000 แถวต่อคำขอ ทำให้ผลไม่ครบสำหรับ ผอ./ผู้ดูแล)
-- แล้วเรียก roster ทีละห้อง — ตอนนี้คืนเฉพาะนักเรียนที่เข้าเกณฑ์ ตรวจสิทธิ์รายห้องเหมือน roster
create or replace function public.consecutive_absences(p_classrooms integer[], p_since date)
returns table (student_id uuid, prefix text, first_name text, last_name text, days integer)
language sql stable security definer set search_path = public as $$
  with rooms as (select c from unnest(p_classrooms) c where can_view_classroom(c)),
  r as (
    select a.student_id, a.status, row_number() over (partition by a.student_id order by a.date desc) rn
    from attendance_daily a where a.classroom_id in (select c from rooms) and a.date >= p_since
  ),
  d as (select r.student_id, coalesce(min(rn) filter (where status <> 4) - 1, count(*))::int days from r group by r.student_id)
  select s.id, s.prefix, s.first_name, s.last_name, d.days
  from d join students s on s.id = d.student_id
  where d.days >= 3 and s.status = 'studying'
    and exists (select 1 from enrollments e where e.student_id = s.id and e.classroom_id in (select c from rooms))
  order by d.days desc, s.first_name
$$;
revoke execute on function public.consecutive_absences(integer[], date) from public, anon;
grant execute on function public.consecutive_absences(integer[], date) to authenticated;
