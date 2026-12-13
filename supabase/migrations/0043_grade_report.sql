-- =====================================================================
-- ระบบแจ้งผลการเรียนออนไลน์ (ผู้ปกครอง/นักเรียนดูผลโดยไม่ต้องมีบัญชี)
-- ข้อมูลผลการเรียนนำเข้าจากไฟล์ระบบเดิม แล้วคำนวณเป็น "บัตรรายงาน" (jsonb) ต่อคนต่อภาค
-- เข้าดูด้วย เลขประจำตัวนักเรียน + รหัส 6 หลักบนสลิป · ผิด 5 ครั้งล็อก 15 นาที (ต่อเลขประจำตัว) และ 30 ครั้งต่อ IP
-- ฟังก์ชันเข้าดู (report_lookup) เรียกได้เฉพาะเซิร์ฟเวอร์ (service_role) เพื่อให้ IP เชื่อถือได้
-- ผู้จัดการ: admin / ฝ่ายวิชาการ (academic) · ครูประจำชั้น: พิมพ์สลิป สร้างรหัสใหม่ เขียนความเห็น ของห้องตนเอง
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

create table if not exists public.report_terms (
  id uuid primary key default gen_random_uuid(),
  year integer not null references public.academic_years(year),
  term smallint not null check (term in (1, 2)),
  status text not null default 'draft' check (status in ('draft', 'published')),
  open_at timestamptz,
  close_at timestamptz,
  grades text[],                                  -- null = ทุกระดับชั้น
  note text check (note is null or length(note) <= 500),
  published_at timestamptz,
  published_by uuid references public.staff(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (year, term),
  check (close_at is null or open_at is null or close_at > open_at)
);

create table if not exists public.report_cards (
  year integer not null,
  term smallint not null check (term in (1, 2)),
  student_id uuid not null references public.students(id) on delete cascade,
  classroom_id integer not null references public.classrooms(id),
  grade_level text not null,
  data jsonb not null,
  comment text check (comment is null or length(comment) <= 600),
  comment_by uuid references public.staff(id),
  comment_at timestamptz,
  imported_by uuid references public.staff(id),
  imported_at timestamptz not null default now(),
  primary key (year, term, student_id),
  foreign key (year, term) references public.report_terms(year, term) on delete cascade
);
create index if not exists report_cards_classroom_idx on public.report_cards (classroom_id);
create index if not exists report_cards_student_idx on public.report_cards (student_id);

create table if not exists public.report_access_codes (
  student_id uuid primary key references public.students(id) on delete cascade,
  code text not null check (code ~ '^[0-9]{6}$'),
  created_by uuid references public.staff(id),
  created_at timestamptz not null default now()
);

create table if not exists public.report_lookup_attempts (
  id bigserial primary key,
  key text not null,
  ok boolean not null,
  at timestamptz not null default now()
);
create index if not exists report_lookup_attempts_key_idx on public.report_lookup_attempts (key, at);

create table if not exists public.report_views (
  student_id uuid not null references public.students(id) on delete cascade,
  year integer not null,
  term smallint not null,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  times integer not null default 1,
  primary key (year, term, student_id)
);

-- ---------------------------------------------------------------------
-- สิทธิ์
-- ---------------------------------------------------------------------
create or replace function public.can_manage_reports() returns boolean
language sql stable security definer set search_path = public as $$
  select has_any_role(array['admin', 'academic'])
$$;

-- ห้องปัจจุบันของนักเรียน (ปีล่าสุดที่ลงทะเบียน)
create or replace function public.report_student_classroom(p_student uuid) returns integer
language sql stable security definer set search_path = public as $$
  select e.classroom_id from enrollments e where e.student_id = p_student order by e.year desc limit 1
$$;

create or replace function public.can_manage_student_report(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_manage_reports() or coalesce(is_homeroom_of(report_student_classroom(p_student)), false)
$$;

alter table public.report_terms enable row level security;
alter table public.report_cards enable row level security;
alter table public.report_access_codes enable row level security;
alter table public.report_lookup_attempts enable row level security;
alter table public.report_views enable row level security;

drop policy if exists report_terms_read on public.report_terms;
create policy report_terms_read on public.report_terms for select to authenticated using ((select public.is_staff()));

drop policy if exists report_cards_read on public.report_cards;
create policy report_cards_read on public.report_cards for select to authenticated
  using ((select public.has_any_role(array['admin', 'academic', 'executive'])) or public.is_homeroom_of(classroom_id));

drop policy if exists report_codes_read on public.report_access_codes;
create policy report_codes_read on public.report_access_codes for select to authenticated
  using ((select public.can_manage_reports()) or public.is_homeroom_of(public.report_student_classroom(student_id)));

drop policy if exists report_views_read on public.report_views;
create policy report_views_read on public.report_views for select to authenticated
  using ((select public.has_any_role(array['admin', 'academic', 'executive']))
    or public.is_homeroom_of(public.report_student_classroom(student_id)));
-- report_lookup_attempts: ไม่มีนโยบาย = ไม่มีใครอ่านได้ (ใช้ภายในฟังก์ชันเท่านั้น)

revoke all on public.report_terms, public.report_cards, public.report_access_codes, public.report_lookup_attempts, public.report_views from anon, public;
revoke insert, update, delete, truncate on public.report_terms, public.report_cards, public.report_access_codes, public.report_lookup_attempts, public.report_views from authenticated;
revoke all on public.report_lookup_attempts from authenticated;
grant select on public.report_terms, public.report_cards, public.report_access_codes, public.report_views to authenticated;
revoke all on sequence public.report_lookup_attempts_id_seq from anon, authenticated, public;

create or replace function public.report_log(p_key text, p_action text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'report_cards', p_key, p_action, p_note)
$$;

create or replace function public.report_require_manager() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_manage_reports() then
    raise exception 'เฉพาะฝ่ายวิชาการและผู้ดูแลระบบ' using errcode = '42501';
  end if;
end $$;

create or replace function public.report_new_code() returns text
language sql volatile security definer set search_path = public as $$
  -- gen_random_uuid() เป็นฟังก์ชันในตัว (สุ่มแบบปลอดภัย) ไม่ต้องพึ่ง pgcrypto ใน schema extensions
  select lpad(((('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint % 1000000))::text, 6, '0')
$$;

-- ---------------------------------------------------------------------
-- ภาคเรียนที่ประกาศผล
-- ---------------------------------------------------------------------
create or replace function public.report_term_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_year int := (p->>'year')::int; v_term int := (p->>'term')::int; v_grades text[];
begin
  perform report_require_manager();
  if v_year is null or v_term not in (1, 2) then raise exception 'กรุณาระบุปีการศึกษาและภาคเรียน' using errcode = '22023'; end if;
  if jsonb_typeof(p->'grades') = 'array' and jsonb_array_length(p->'grades') > 0 then
    select array_agg(x) into v_grades from jsonb_array_elements_text(p->'grades') x;
  end if;
  insert into academic_years (year) values (v_year) on conflict do nothing;
  insert into report_terms as t (year, term, open_at, close_at, grades, note)
  values (v_year, v_term, nullif(p->>'open_at', '')::timestamptz, nullif(p->>'close_at', '')::timestamptz, v_grades, nullif(trim(p->>'note'), ''))
  on conflict (year, term) do update set open_at = excluded.open_at, close_at = excluded.close_at,
    grades = excluded.grades, note = excluded.note, updated_at = now()
  returning id into v_id;
  perform report_log(v_id::text, 'update', format('ตั้งค่าการประกาศผลการเรียน %s/%s', v_term, v_year));
  return v_id;
end $$;

create or replace function public.report_term_publish(p_id uuid, p_publish boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare t report_terms; n int;
begin
  perform report_require_manager();
  select * into t from report_terms where id = p_id for update;
  if t.id is null then raise exception 'ไม่พบภาคเรียน' using errcode = 'P0002'; end if;
  select count(*) into n from report_cards where year = t.year and term = t.term;
  if p_publish and n = 0 then raise exception 'ยังไม่มีผลการเรียนในภาคนี้ กรุณานำเข้าก่อน' using errcode = '22023'; end if;
  update report_terms set status = case when p_publish then 'published' else 'draft' end,
    published_at = case when p_publish then now() end, published_by = case when p_publish then my_staff_id() end, updated_at = now()
  where id = p_id;
  perform report_log(p_id::text, 'update', format('%s %s/%s (%s คน)',
    case when p_publish then 'ประกาศผลการเรียน' else 'ยกเลิกการประกาศผลการเรียน' end, t.term, t.year, n));
  return n;
end $$;

-- ---------------------------------------------------------------------
-- นำเข้าบัตรรายงาน: [{student_code, grade_level, data}] → จับคู่กับนักเรียนที่ลงทะเบียนในปีนั้น
-- ความเห็นครูเดิมคงไว้
-- ---------------------------------------------------------------------
create or replace function public.report_import(p_year integer, p_term integer, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; n int := 0; v_unmatched text[] := '{}'; v_student uuid; v_class int; v_code text;
begin
  perform report_require_manager();
  if p_term not in (1, 2) then raise exception 'ภาคเรียนไม่ถูกต้อง' using errcode = '22023'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = '22023'; end if;
  insert into academic_years (year) values (p_year) on conflict do nothing;
  insert into report_terms (year, term) values (p_year, p_term) on conflict do nothing;
  for v in select * from jsonb_array_elements(p_rows) loop
    v_code := nullif(regexp_replace(coalesce(v->>'student_code', ''), '\s', '', 'g'), '');
    v_student := null; v_class := null;
    select s.id, e.classroom_id into v_student, v_class
    from students s join enrollments e on e.student_id = s.id and e.year = p_year
    where s.student_code = v_code
    order by (s.status = 'studying') desc limit 1;
    if v_student is null or jsonb_typeof(v->'data') <> 'object' then
      v_unmatched := v_unmatched || coalesce(v_code, '?');
      continue;
    end if;
    insert into report_cards as c (year, term, student_id, classroom_id, grade_level, data, imported_by, imported_at)
    values (p_year, p_term, v_student, v_class, coalesce(nullif(v->>'grade_level', ''), '-'), v->'data', my_staff_id(), now())
    on conflict (year, term, student_id) do update set classroom_id = excluded.classroom_id, grade_level = excluded.grade_level,
      data = excluded.data, imported_by = excluded.imported_by, imported_at = now();
    n := n + 1;
  end loop;
  perform report_log(format('%s/%s', p_term, p_year), 'update',
    format('นำเข้าผลการเรียน %s/%s %s คน · ไม่พบในทะเบียน %s', p_term, p_year, n, coalesce(array_length(v_unmatched, 1), 0)));
  return jsonb_build_object('saved', n, 'unmatched', to_jsonb(v_unmatched));
end $$;

create or replace function public.report_remove_term_cards(p_year integer, p_term integer) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform report_require_manager();
  if exists (select 1 from report_terms where year = p_year and term = p_term and status = 'published') then
    raise exception 'ยกเลิกการประกาศผลก่อนลบข้อมูล' using errcode = '22023';
  end if;
  delete from report_cards where year = p_year and term = p_term;
  get diagnostics n = row_count;
  perform report_log(format('%s/%s', p_term, p_year), 'delete', format('ลบผลการเรียนที่นำเข้า %s/%s %s คน', p_term, p_year, n));
  return n;
end $$;

-- ---------------------------------------------------------------------
-- รหัสเข้าดูผล (ครูประจำชั้นของห้อง หรือฝ่ายวิชาการ)
-- ---------------------------------------------------------------------
create or replace function public.report_codes_ensure(p_classroom integer) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (can_manage_reports() or is_homeroom_of(p_classroom)) then
    raise exception 'เฉพาะครูประจำชั้นของห้องนี้และฝ่ายวิชาการ' using errcode = '42501';
  end if;
  insert into report_access_codes (student_id, code, created_by)
  select e.student_id, report_new_code(), my_staff_id()
  from enrollments e join students s on s.id = e.student_id
  where e.classroom_id = p_classroom and s.status = 'studying'
  on conflict (student_id) do nothing;
  get diagnostics n = row_count;
  if n > 0 then perform report_log(p_classroom::text, 'insert', format('สร้างรหัสเข้าดูผลการเรียน %s คน', n)); end if;
  return n;
end $$;

create or replace function public.report_code_reset(p_student uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_code text := report_new_code();
begin
  if not can_manage_student_report(p_student) then
    raise exception 'เฉพาะครูประจำชั้นของนักเรียนคนนี้และฝ่ายวิชาการ' using errcode = '42501';
  end if;
  insert into report_access_codes (student_id, code, created_by) values (p_student, v_code, my_staff_id())
  on conflict (student_id) do update set code = excluded.code, created_by = excluded.created_by, created_at = now();
  delete from report_lookup_attempts where key = 'sc:' || (select student_code from students where id = p_student);
  perform report_log(p_student::text, 'update', 'สร้างรหัสเข้าดูผลการเรียนใหม่ 1 คน');
  return v_code;
end $$;

-- ความเห็นครูประจำชั้นถึงผู้ปกครอง
create or replace function public.report_set_comment(p_year integer, p_term integer, p_student uuid, p_comment text) returns void
language plpgsql security definer set search_path = public as $$
declare v_class int;
begin
  select classroom_id into v_class from report_cards where year = p_year and term = p_term and student_id = p_student;
  if v_class is null then raise exception 'ไม่พบผลการเรียนของนักเรียนในภาคนี้' using errcode = 'P0002'; end if;
  if not (can_manage_reports() or is_homeroom_of(v_class)) then
    raise exception 'เฉพาะครูประจำชั้นของห้องนี้และฝ่ายวิชาการ' using errcode = '42501';
  end if;
  update report_cards set comment = nullif(trim(p_comment), ''), comment_by = my_staff_id(), comment_at = now()
  where year = p_year and term = p_term and student_id = p_student;
end $$;

-- ---------------------------------------------------------------------
-- เข้าดูผล (เรียกจากเซิร์ฟเวอร์เท่านั้น)
-- คืน {error} หรือ {student, reports[]} · ข้อความผิดพลาดเหมือนกันทั้งกรณีไม่พบนักเรียนและรหัสผิด
-- ---------------------------------------------------------------------
create or replace function public.report_lookup(p_student_code text, p_code text, p_ip text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sc text := regexp_replace(coalesce(p_student_code, ''), '[^0-9A-Za-z]', '', 'g');
  v_pin text := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');
  k_sc text; k_ip text := 'ip:' || left(coalesce(nullif(p_ip, ''), 'unknown'), 64);
  v_fail_sc int; v_fail_ip int; v_last timestamptz; s students; v_ok boolean; v_reports jsonb; v_class int; v_number int;
begin
  if v_sc = '' or length(v_sc) > 20 then return jsonb_build_object('error', 'invalid', 'remaining', 5); end if;
  k_sc := 'sc:' || v_sc;
  delete from report_lookup_attempts where at < now() - interval '1 day';
  select count(*), max(at) into v_fail_sc, v_last from report_lookup_attempts where key = k_sc and not ok and at > now() - interval '15 minutes';
  select count(*) into v_fail_ip from report_lookup_attempts where key = k_ip and not ok and at > now() - interval '15 minutes';
  if v_fail_sc >= 5 or v_fail_ip >= 30 then
    return jsonb_build_object('error', 'locked', 'minutes',
      greatest(1, ceil(extract(epoch from (coalesce(v_last, now()) + interval '15 minutes' - now())) / 60)::int));
  end if;

  select st.* into s from students st
  where st.student_code = v_sc and st.status = 'studying' limit 1;
  v_ok := s.id is not null and length(v_pin) = 6
    and exists (select 1 from report_access_codes c where c.student_id = s.id and c.code = v_pin);
  if not v_ok then
    insert into report_lookup_attempts (key, ok) values (k_sc, false), (k_ip, false);
    return jsonb_build_object('error', 'invalid', 'remaining', greatest(0, 4 - v_fail_sc));
  end if;
  delete from report_lookup_attempts where key = k_sc;
  insert into report_lookup_attempts (key, ok) values (k_ip, true);

  select coalesce(jsonb_agg(jsonb_build_object(
      'year', c.year, 'term', c.term, 'grade_level', c.grade_level,
      'classroom', cl.grade || '/' || cl.room, 'data', c.data, 'comment', c.comment,
      'homeroom', (select coalesce(jsonb_agg(trim(coalesce(st.prefix, '') || st.first_name || ' ' || st.last_name) order by st.first_name), '[]')
                   from homeroom_assignments h join staff st on st.id = h.staff_id
                   where h.classroom_id = c.classroom_id and h.kind = 'homeroom')
    ) order by c.year desc, c.term desc), '[]'), max(c.classroom_id)
  into v_reports, v_class
  from report_cards c
  join report_terms t on t.year = c.year and t.term = c.term
  join classrooms cl on cl.id = c.classroom_id
  where c.student_id = s.id and t.status = 'published'
    and (t.open_at is null or now() >= t.open_at) and (t.close_at is null or now() <= t.close_at)
    and (t.grades is null or c.grade_level = any(t.grades));

  if jsonb_array_length(v_reports) = 0 then
    return jsonb_build_object('error', 'not_open', 'message',
      (select note from report_terms where status = 'published' or open_at is not null order by year desc, term desc limit 1));
  end if;

  insert into report_views as w (student_id, year, term)
  select s.id, (r->>'year')::int, (r->>'term')::smallint from jsonb_array_elements(v_reports) r
  on conflict (year, term, student_id) do update set last_at = now(), times = w.times + 1;

  select e.number into v_number from enrollments e where e.student_id = s.id order by e.year desc limit 1;
  return jsonb_build_object(
    'student', jsonb_build_object('name', trim(coalesce(s.prefix, '') || s.first_name || ' ' || s.last_name),
      'student_code', s.student_code, 'number', v_number),
    'reports', v_reports);
end $$;

-- ฟังก์ชันภายใน
revoke all on function public.report_log(text, text, text), public.report_require_manager(), public.report_new_code()
  from public, anon, authenticated;
-- เข้าดูผล: เฉพาะเซิร์ฟเวอร์
revoke all on function public.report_lookup(text, text, text) from public, anon, authenticated;
grant execute on function public.report_lookup(text, text, text) to service_role;
-- ฟังก์ชันที่ผู้ใช้เรียก (ตรวจสิทธิ์ภายใน)
revoke all on function public.can_manage_reports(), public.report_student_classroom(uuid), public.can_manage_student_report(uuid),
  public.report_term_save(jsonb), public.report_term_publish(uuid, boolean), public.report_import(integer, integer, jsonb),
  public.report_remove_term_cards(integer, integer), public.report_codes_ensure(integer), public.report_code_reset(uuid),
  public.report_set_comment(integer, integer, uuid, text) from public, anon;
grant execute on function public.can_manage_reports(), public.report_student_classroom(uuid), public.can_manage_student_report(uuid),
  public.report_term_save(jsonb), public.report_term_publish(uuid, boolean), public.report_import(integer, integer, jsonb),
  public.report_remove_term_cards(integer, integer), public.report_codes_ensure(integer), public.report_code_reset(uuid),
  public.report_set_comment(integer, integer, uuid, text) to authenticated;
