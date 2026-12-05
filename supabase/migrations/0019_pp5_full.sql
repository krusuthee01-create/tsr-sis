-- =====================================================================
-- ปพ.5 นำเข้าให้ครบ: คะแนนรายหน่วย อัตราส่วนคะแนน เวลาเรียน น้ำหนัก-ส่วนสูง ครูประจำวิชา
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

alter table public.grade_results add column if not exists unit_scores numeric[];

-- หัวคอลัมน์คะแนนระหว่างเรียน (ชื่อหน่วย/ตัวชี้วัด คะแนนเต็ม) และอัตราส่วนระหว่างภาค : ปลายภาค ของวิชาในห้อง
create table if not exists public.grade_units (
  classroom_id integer not null references public.classrooms(id),
  year integer not null,
  term smallint not null check (term in (1, 2)),
  subject_id integer not null references public.subjects(id) on delete restrict,
  mid_ratio numeric(6,2),
  final_ratio numeric(6,2),
  items jsonb not null default '[]',      -- [{"label":"หน่วยที่ 1","max":4}, ...] เรียงตาม unit_scores
  import_id uuid,
  primary key (classroom_id, year, term, subject_id)
);

-- เวลาเรียนตาม ปพ.5 (ตัวเลขทางการ สำหรับ ปพ.5 / SAR / เกณฑ์ 80%)
create table if not exists public.pp5_attendance_terms (
  student_id uuid not null references public.students(id) on delete cascade,
  year integer not null,
  term smallint not null check (term in (1, 2)),
  classroom_id integer not null references public.classrooms(id),
  school_days integer not null,
  present integer not null,
  late integer not null default 0,
  sick integer not null default 0,
  leave integer not null default 0,
  absent integer not null default 0,
  import_id uuid,
  imported_at timestamptz not null default now(),
  primary key (student_id, year, term)
);

-- ภาคเรียนของวันที่: ตามช่วงภาคเรียนที่ตั้งไว้ ถ้าไม่มีใช้ พ.ค.–ต.ค. = 1 นอกนั้น = 2
create or replace function public.term_of(p_year integer, p_date date) returns smallint
language sql stable set search_path = public as $$
  select coalesce(
    (select t.term from terms t where t.year = p_year and p_date between t.start_date and t.end_date limit 1),
    case when extract(month from p_date) between 5 and 10 then 1 else 2 end)::smallint
$$;

drop function if exists public.import_pp5(integer, smallint, text, jsonb, jsonb, boolean);
create or replace function public.import_pp5(p_classroom integer, p_term smallint, p_file_name text,
  p_subjects jsonb, p_students jsonb, p_dry_run boolean default true, p_units jsonb default '[]'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_year integer;
  v_import uuid := gen_random_uuid();
  r jsonb;
begin
  if not can_import_grades(p_classroom) then
    raise exception 'นำเข้าได้เฉพาะครูที่ปรึกษาของห้องนี้ งานวิชาการ หรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  select year into v_year from classrooms where id = p_classroom;
  if v_year is null then raise exception 'ไม่พบห้องเรียน' using errcode = '22023'; end if;
  drop table if exists _st, _new, _old, _na;

  create temp table _st on commit drop as
    select x.citizen_id, x.number, s.id as sid, x.results, x.assessments,
      exists (select 1 from enrollments e where e.student_id = s.id and e.year = v_year and e.classroom_id = p_classroom) as in_room
    from jsonb_to_recordset(p_students) x(citizen_id text, number integer, results jsonb, assessments jsonb)
    left join students s on s.citizen_id = x.citizen_id;

  create temp table _new on commit drop as
    select st.sid, y.code, y.term::smallint as term, y.mid, y.final, y.total, y.percent, y.grade,
      case when jsonb_typeof(y.units) = 'array'
        then array(select u::numeric from jsonb_array_elements_text(y.units) with ordinality e(u, i) order by i) end as units
    from _st st, jsonb_to_recordset(st.results) y(code text, term integer, mid numeric, final numeric, total numeric, percent numeric, grade text, units jsonb)
    where st.sid is not null;

  create temp table _old on commit drop as
    select g.student_id as sid, sub.code, g.term, g.total, g.grade, g.unit_scores as units
    from grade_results g join subjects sub on sub.id = g.subject_id
    where g.year = v_year and g.student_id in (select sid from _st where sid is not null)
      and g.term in (select distinct term from _new)
      and sub.code in (select x ->> 'code' from jsonb_array_elements(p_subjects) x);

  create temp table _na on commit drop as
    select st.sid, a.term::smallint as term, a.kind, coalesce(a.items, '[]'::jsonb) as items, a.result
    from _st st, jsonb_to_recordset(st.assessments) a(term integer, kind text, items jsonb, result text)
    where st.sid is not null;

  r := jsonb_build_object(
    'year', v_year,
    'students', (select count(*) from _st),
    'matched', (select count(*) from _st where sid is not null),
    'unmatched', coalesce((select jsonb_agg(number order by number) from _st where sid is null), '[]'),
    'other_room', coalesce((select jsonb_agg(number order by number) from _st where sid is not null and not in_room), '[]'),
    'subjects_new', (select count(*) from jsonb_array_elements(p_subjects) x where not exists (select 1 from subjects s where s.code = x ->> 'code')),
    'terms', coalesce((select jsonb_agg(distinct term) from _new), '[]'),
    'added', (select count(*) from _new n where not exists (select 1 from _old o where o.sid = n.sid and o.code = n.code and o.term = n.term)),
    'changed', (select count(*) from _new n join _old o on o.sid = n.sid and o.code = n.code and o.term = n.term
                where o.grade is distinct from n.grade or o.total is distinct from n.total or o.units is distinct from n.units),
    'unchanged', (select count(*) from _new n join _old o on o.sid = n.sid and o.code = n.code and o.term = n.term
                where o.grade is not distinct from n.grade and o.total is not distinct from n.total and o.units is not distinct from n.units),
    'removed', (select count(*) from _old o where not exists (select 1 from _new n where o.sid = n.sid and o.code = n.code and o.term = n.term)),
    'assessments', (select count(*) from _na),
    'unit_scores', (select coalesce(sum((select count(*) from unnest(n.units) u where u is not null)), 0) from _new n));

  if p_dry_run then return r; end if;

  insert into subjects (code, name, hours_per_year, learning_area, grade)
  select x ->> 'code', x ->> 'name', (x ->> 'hours')::numeric, nullif(x ->> 'area', ''), nullif(x ->> 'grade', '')
  from jsonb_array_elements(p_subjects) x
  on conflict (code) do update set name = excluded.name,
    hours_per_year = coalesce(excluded.hours_per_year, subjects.hours_per_year),
    learning_area = coalesce(excluded.learning_area, subjects.learning_area),
    grade = coalesce(subjects.grade, excluded.grade);

  -- คะแนนที่ถูกลบออกจากไฟล์ใหม่ ลบออกจากระบบด้วย (ใช้ไฟล์ล่าสุด)
  delete from grade_results g using subjects sub, _old o
  where sub.id = g.subject_id and o.sid = g.student_id and o.code = sub.code and o.term = g.term and g.year = v_year
    and not exists (select 1 from _new n where n.sid = o.sid and n.code = o.code and n.term = o.term);

  insert into grade_results (student_id, year, term, subject_id, classroom_id, mid_score, final_score, total, percent, grade, unit_scores, import_id, imported_at)
  select n.sid, v_year, n.term, sub.id, p_classroom, n.mid, n.final, n.total, n.percent, n.grade, n.units, v_import, now()
  from _new n join subjects sub on sub.code = n.code
  on conflict (student_id, year, term, subject_id) do update set classroom_id = excluded.classroom_id,
    mid_score = excluded.mid_score, final_score = excluded.final_score, total = excluded.total, percent = excluded.percent,
    grade = excluded.grade, unit_scores = excluded.unit_scores, import_id = excluded.import_id, imported_at = excluded.imported_at;

  -- หัวคอลัมน์คะแนนรายหน่วยและอัตราส่วนคะแนนของแต่ละวิชา
  insert into grade_units (classroom_id, year, term, subject_id, mid_ratio, final_ratio, items, import_id)
  select p_classroom, v_year, (u ->> 'term')::smallint, sub.id, (u ->> 'mid_ratio')::numeric, (u ->> 'final_ratio')::numeric,
    coalesce(u -> 'items', '[]'), v_import
  from jsonb_array_elements(p_units) u join subjects sub on sub.code = u ->> 'code'
  on conflict (classroom_id, year, term, subject_id) do update set mid_ratio = excluded.mid_ratio,
    final_ratio = excluded.final_ratio, items = excluded.items, import_id = excluded.import_id;

  delete from student_assessments a
  where a.year = v_year and a.student_id in (select sid from _st where sid is not null)
    and not exists (select 1 from _na n where n.sid = a.student_id and n.term = a.term and n.kind = a.kind);
  insert into student_assessments (student_id, year, term, classroom_id, kind, items, result, import_id)
  select n.sid, v_year, n.term, p_classroom, n.kind, n.items, n.result, v_import from _na n
  on conflict (student_id, year, term, kind) do update set classroom_id = excluded.classroom_id, items = excluded.items,
    result = excluded.result, import_id = excluded.import_id;

  insert into grade_imports (id, classroom_id, year, term, file_name, summary, imported_by)
  values (v_import, p_classroom, v_year, p_term, p_file_name, r, my_staff_id());
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'grade_results', p_classroom::text, 'import',
    format('นำเข้า ปพ.5 %s: เพิ่ม %s แก้ไข %s ลบ %s รายการ', coalesce(p_file_name, ''), r ->> 'added', r ->> 'changed', r ->> 'removed'));
  return r;
end $$;

-- เวลาเรียนรายวันจาก ปพ.5: p_rows [{citizen_id, days:[["2026-05-18",0], ...]}] รหัส 0 มา 1 สาย 2 ลาป่วย 3 ลากิจ 4 ขาด
-- เติมเฉพาะวันที่ระบบยังไม่มี (ไม่เขียนทับเช็กชื่อในระบบ) และเก็บสรุปรายภาคเป็นตัวเลขทางการ
create or replace function public.import_pp5_attendance(p_classroom integer, p_rows jsonb, p_dry_run boolean default true)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_year integer; v_import uuid := gen_random_uuid(); r jsonb; n_added integer := 0;
begin
  if not can_import_grades(p_classroom) then
    raise exception 'นำเข้าได้เฉพาะครูที่ปรึกษาของห้องนี้ งานวิชาการ หรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  select year into v_year from classrooms where id = p_classroom;
  drop table if exists _ad;
  create temp table _ad on commit drop as
    select s.id as sid, (d ->> 0)::date as d, (d ->> 1)::smallint as code
    from jsonb_to_recordset(p_rows) x(citizen_id text, days jsonb)
    join students s on s.citizen_id = x.citizen_id, jsonb_array_elements(x.days) d
    where (d ->> 1)::smallint between 0 and 4 and (d ->> 0)::date <= today_th();

  r := jsonb_build_object(
    'students', (select count(distinct sid) from _ad),
    'unmatched', (select count(*) from jsonb_to_recordset(p_rows) x(citizen_id text) where not exists (select 1 from students s where s.citizen_id = x.citizen_id)),
    'days', (select count(*) from _ad),
    'dates', (select count(distinct d) from _ad),
    'new_days', (select count(*) from _ad a where not exists (select 1 from attendance_daily t where t.student_id = a.sid and t.date = a.d)),
    'existing_days', (select count(*) from _ad a where exists (select 1 from attendance_daily t where t.student_id = a.sid and t.date = a.d)),
    'terms', coalesce((select jsonb_agg(x order by x.term) from (
      select term_of(v_year, d) as term, count(distinct d) as school_days,
        round(100.0 * count(*) filter (where code <= 1) / nullif(count(*), 0), 2) as present_pct
      from _ad group by 1) x), '[]'));
  if p_dry_run then return r; end if;

  insert into attendance_daily (student_id, date, classroom_id, status, note)
  select sid, d, p_classroom, code, 'จาก ปพ.5' from _ad
  on conflict (student_id, date) do nothing;
  get diagnostics n_added = row_count;

  insert into pp5_attendance_terms (student_id, year, term, classroom_id, school_days, present, late, sick, leave, absent, import_id, imported_at)
  select sid, v_year, term_of(v_year, d), p_classroom, count(*), count(*) filter (where code <= 1), count(*) filter (where code = 1),
    count(*) filter (where code = 2), count(*) filter (where code = 3), count(*) filter (where code = 4), v_import, now()
  from _ad group by sid, term_of(v_year, d)
  on conflict (student_id, year, term) do update set classroom_id = excluded.classroom_id, school_days = excluded.school_days,
    present = excluded.present, late = excluded.late, sick = excluded.sick, leave = excluded.leave, absent = excluded.absent,
    import_id = excluded.import_id, imported_at = excluded.imported_at;

  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'attendance_daily', p_classroom::text, 'import',
    format('นำเข้าเวลาเรียนจาก ปพ.5: เติม %s วัน (มีอยู่แล้ว %s วัน ไม่เขียนทับ)', n_added, r ->> 'existing_days'));
  return r || jsonb_build_object('added', n_added);
end $$;

-- น้ำหนัก-ส่วนสูงจาก ปพ.5: p_rows [{citizen_id, date, w, h}] สร้างรอบรายเดือนถ้ายังไม่มี
-- ถ้านักเรียนมีข้อมูลในรอบนั้นแล้ว ใช้ข้อมูลในระบบ (ไม่นำเข้าซ้ำ)
create or replace function public.import_pp5_measurements(p_classroom integer, p_rows jsonb, p_dry_run boolean default true)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_year integer; m text[] := array['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  e record; g record; v_count integer := 0; r jsonb;
begin
  if not can_import_grades(p_classroom) then
    raise exception 'นำเข้าได้เฉพาะครูที่ปรึกษาของห้องนี้ งานวิชาการ หรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  select year into v_year from classrooms where id = p_classroom;
  drop table if exists _ms;
  create temp table _ms on commit drop as
    select s.id as sid, s.gender, s.birth_date, x.date as d, x.w, x.h,
      m[extract(month from x.date)::int] || ' ' || (extract(year from x.date)::int + 543) as round
    from jsonb_to_recordset(p_rows) x(citizen_id text, date date, w numeric, h numeric)
    join students s on s.citizen_id = x.citizen_id
    where x.w between 5 and 150 and x.h between 50 and 210 and x.date <= today_th();
  r := jsonb_build_object(
    'rows', (select count(*) from _ms),
    'rounds', coalesce((select jsonb_agg(distinct round) from _ms), '[]'),
    'new', (select count(*) from _ms x where not exists (select 1 from measurements mm join measurement_rounds rd on rd.id = mm.round_id
              where mm.student_id = x.sid and rd.year = v_year and rd.name = x.round)),
    'kept', (select count(*) from _ms x where exists (select 1 from measurements mm join measurement_rounds rd on rd.id = mm.round_id
              where mm.student_id = x.sid and rd.year = v_year and rd.name = x.round)));
  if p_dry_run then return r; end if;

  insert into measurement_rounds (year, name, start_date, end_date)
  select distinct v_year, round, date_trunc('month', d)::date, (date_trunc('month', d) + interval '1 month - 1 day')::date from _ms
  on conflict (year, name) do nothing;
  for e in
    select x.*, rd.id as round_id from _ms x join measurement_rounds rd on rd.year = v_year and rd.name = x.round
    where not exists (select 1 from measurements mm where mm.student_id = x.sid and mm.round_id = rd.id)
  loop
    select * into g from classify_growth(case e.gender when 'ช' then 1 when 'ญ' then 2 end::smallint, age_in_months(e.birth_date, e.d), e.w, e.h);
    insert into measurements (student_id, round_id, classroom_id, measured_on, weight, height, age_months, wfa, hfa, wfh)
    values (e.sid, e.round_id, p_classroom, e.d, e.w, e.h, age_in_months(e.birth_date, e.d), g.wfa, g.hfa, g.wfh)
    on conflict (student_id, round_id) do nothing;
    v_count := v_count + 1;
  end loop;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'measurements', p_classroom::text, 'import', format('นำเข้าน้ำหนักส่วนสูงจาก ปพ.5 %s รายการ', v_count));
  return r || jsonb_build_object('added', v_count);
end $$;

-- ครูประจำวิชาจาก ปพ.5 (ผู้ใช้ยืนยันการจับคู่ชื่อแล้ว): p_pairs [{code, staff_id}]
create or replace function public.assign_pp5_teachers(p_classroom integer, p_term smallint, p_pairs jsonb)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_term integer; n integer;
begin
  if not has_any_role(array['admin', 'academic']) then
    raise exception 'มอบหมายการสอนได้เฉพาะงานวิชาการหรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  select t.id into v_term from terms t join classrooms c on c.year = t.year where c.id = p_classroom and t.term = p_term;
  if v_term is null then raise exception 'ยังไม่ได้ตั้งภาคเรียนที่ % ของปีการศึกษานี้ (ตั้งค่า › ปีการศึกษา/ปฏิทิน)', p_term using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_pairs) x where x ->> 'staff_id' is not null and not exists (select 1 from subjects s where s.code = x ->> 'code')) then
    raise exception 'ยังไม่มีรายวิชาในระบบ กรุณายืนยันนำเข้าผลการเรียนของไฟล์นี้ก่อน แล้วจึงบันทึกครูประจำวิชา' using errcode = '22023';
  end if;
  insert into teaching_assignments (term_id, subject_id, classroom_id, staff_id)
  select v_term, s.id, p_classroom, (x ->> 'staff_id')::uuid
  from jsonb_array_elements(p_pairs) x join subjects s on s.code = x ->> 'code'
  where x ->> 'staff_id' is not null
  on conflict (term_id, subject_id, classroom_id) do update set staff_id = excluded.staff_id;
  get diagnostics n = row_count;
  return n;
end $$;

alter table public.grade_units enable row level security;
alter table public.pp5_attendance_terms enable row level security;
drop policy if exists grade_units_read on public.grade_units;
create policy grade_units_read on public.grade_units for select to authenticated using (public.can_view_grades(classroom_id, subject_id));
drop policy if exists pp5_attendance_terms_read on public.pp5_attendance_terms;
create policy pp5_attendance_terms_read on public.pp5_attendance_terms for select to authenticated using (public.can_view_classroom(classroom_id));
grant select on public.grade_units, public.pp5_attendance_terms to authenticated, service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
