-- =====================================================================
-- ระบบผลงาน: นักเรียน · ครู/บุคลากร · ผู้บริหาร · โรงเรียน
-- ผลงาน 1 รายการบันทึกครั้งเดียว แล้วผูกกับทุกคนที่เกี่ยวข้อง (achievement_people)
-- ครูบันทึกผลงานของตนเองและนักเรียนที่ฝึกสอน · ผู้ตรวจสอบผลงานยืนยันเทียบกับเกียรติบัตร
-- ผู้ตรวจสอบ = ผู้ดูแลระบบ · บทบาท "achievement" (ผู้ตรวจสอบผลงาน) · ผู้อำนวยการ
-- ครูทุกคนเห็นผลงานที่ยืนยันแล้วของทั้งโรงเรียน (ชื่อ ชั้น ไม่มีข้อมูลอ่อนไหว) · ผลงานที่ยังไม่ยืนยันเห็นเฉพาะผู้เกี่ยวข้อง
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

-- บทบาทใหม่: ผู้ตรวจสอบผลงาน
alter table public.staff drop constraint if exists staff_roles_check;
alter table public.staff add constraint staff_roles_check
  check (roles <@ array['admin','executive','health','guidance','academic','achievement']::text[]);

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('competition', 'honor', 'innovation', 'best_practice', 'publication',
    'speaker', 'scholarship', 'school_award', 'quality', 'other')),
  level text check (level in ('school', 'network', 'area', 'province', 'region', 'national', 'international')),
  result text check (result in ('winner', 'runner_up_1', 'runner_up_2', 'gold', 'silver', 'bronze', 'honorable', 'participant', 'other')),
  result_note text check (result_note is null or length(result_note) <= 200),
  title text not null check (length(trim(title)) between 1 and 300),
  event_name text check (event_name is null or length(event_name) <= 300),
  organizer text check (organizer is null or length(organizer) <= 300),
  award_date date not null,
  year integer not null check (year between 2500 and 2700),
  term smallint not null check (term in (1, 2)),
  fiscal_year integer generated always as (extract(year from award_date)::int + 543 + case when extract(month from award_date) >= 10 then 1 else 0 end) stored,
  description text check (description is null or length(description) <= 4000),
  for_school boolean not null default false,              -- นับเป็นผลงานของโรงเรียนด้วย
  sar_standards text[] not null default '{}' check (cardinality(sar_standards) <= 12 and sar_standards <@ array['1','1.1','1.2','2','3']::text[]),
  -- หลักฐาน: path ใน bucket achievement-files หรือ URL (ข้อมูลนำเข้า)
  certificate text check (certificate is null or length(certificate) <= 2000),
  photos text[] not null default '{}' check (cardinality(photos) <= 6),
  link_url text check (link_url is null or link_url ~ '^https?://\S+$'),
  -- การเผยแพร่สาธารณะ (ทำเนียบเกียรติยศ) · ภาพแสดงเฉพาะเมื่อยืนยันว่ามีความยินยอมแล้ว
  publish boolean not null default false,
  photo_consent boolean not null default false,
  -- ผู้บันทึกและการตรวจสอบ
  created_by uuid references public.staff(id),
  status text not null default 'submitted' check (status in ('submitted', 'verified', 'rejected')),
  reviewed_by uuid references public.staff(id),
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 1000),
  legacy_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists achievements_date_idx on public.achievements (year, award_date desc);
create index if not exists achievements_status_idx on public.achievements (status, award_date desc);
create index if not exists achievements_creator_idx on public.achievements (created_by, award_date desc);

-- ผู้เกี่ยวข้อง: นักเรียน / บุคลากร / บุคคลภายนอก · ชื่อและชั้นเก็บไว้ ณ วันที่ได้รับ
create table if not exists public.achievement_people (
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  seq smallint not null check (seq between 1 and 100),
  kind text not null check (kind in ('student', 'staff', 'external')),
  student_id uuid references public.students(id) on delete set null,
  staff_id uuid references public.staff(id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 200),
  class_label text check (class_label is null or length(class_label) <= 40),
  role text not null default 'awardee' check (role in ('awardee', 'coach', 'supervisor', 'other')),
  primary key (achievement_id, seq),
  check (kind <> 'student' or staff_id is null),
  check (kind <> 'staff' or student_id is null),
  check (kind <> 'external' or (student_id is null and staff_id is null))
);
create index if not exists achievement_people_student_idx on public.achievement_people (student_id) where student_id is not null;
create index if not exists achievement_people_staff_idx on public.achievement_people (staff_id) where staff_id is not null;
create unique index if not exists achievement_people_student_uq on public.achievement_people (achievement_id, student_id) where student_id is not null;
create unique index if not exists achievement_people_staff_uq on public.achievement_people (achievement_id, staff_id) where staff_id is not null;

-- ---------------------------------------------------------------------
-- สิทธิ์
-- ---------------------------------------------------------------------
create or replace function public.can_review_achievements() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(saraban_role() = 'director', false) or has_any_role(array['admin', 'achievement'])
$$;

-- เห็น: ผลงานที่ยืนยันแล้ว (บุคลากรทุกคน) · ผู้บันทึก · บุคลากรที่ถูกผูก · ผู้ตรวจสอบ
create or replace function public.can_see_achievement(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_staff() and (can_review_achievements()
    or exists (select 1 from achievements a where a.id = p_id and (a.status = 'verified' or a.created_by = my_staff_id()))
    or exists (select 1 from achievement_people p where p.achievement_id = p_id and p.staff_id = my_staff_id()))
$$;

-- แก้ไข: ผู้บันทึกจนกว่าจะยืนยัน · ผู้ตรวจสอบได้เสมอ
create or replace function public.can_edit_achievement(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_review_achievements()
    or exists (select 1 from achievements a where a.id = p_id and a.created_by = my_staff_id() and a.status <> 'verified')
$$;

create or replace function public.achievements_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_t record;
begin
  if tg_op = 'INSERT' then
    if new.legacy_id is null then new.created_by := my_staff_id(); end if;
    if current_setting('ach.review', true) is distinct from 'on' then
      new.status := 'submitted'; new.reviewed_by := null; new.reviewed_at := null; new.review_note := null;
    end if;
  else
    new.created_by := old.created_by; new.legacy_id := old.legacy_id; new.created_at := old.created_at;
    if current_setting('ach.review', true) is distinct from 'on' then
      -- ผู้บันทึกแก้ไขผลงานที่ถูกส่งคืน → กลับเป็นรอตรวจ · การยืนยันเปลี่ยนได้ทาง achievement_review เท่านั้น
      new.status := case when old.status = 'verified' then 'verified' else 'submitted' end;
      new.reviewed_by := case when old.status = 'verified' then old.reviewed_by end;
      new.reviewed_at := case when old.status = 'verified' then old.reviewed_at end;
      new.review_note := case when old.status = 'verified' then old.review_note end;
    end if;
    new.updated_at := now();
  end if;
  select t.year, t.term into v_t from term_of_date(new.award_date) t;
  new.year := v_t.year; new.term := v_t.term;
  if new.award_date < date '1990-01-01' or new.award_date > current_date + 366 then
    raise exception 'วันที่ได้รับผลงานไม่ถูกต้อง (ใช้ปี พ.ศ. ในปฏิทิน)' using errcode = '22023';
  end if;
  if not new.publish then new.photo_consent := false; end if;
  return new;
end $$;
drop trigger if exists achievements_before on public.achievements;
create trigger achievements_before before insert or update on public.achievements for each row execute function public.achievements_before();

alter table public.achievements enable row level security;
alter table public.achievement_people enable row level security;

drop policy if exists achievements_read on public.achievements;
create policy achievements_read on public.achievements for select to authenticated
  using (created_by = public.my_staff_id() or public.can_see_achievement(id));
drop policy if exists achievements_insert on public.achievements;
create policy achievements_insert on public.achievements for insert to authenticated with check (public.is_staff() and legacy_id is null);
drop policy if exists achievements_update on public.achievements;
create policy achievements_update on public.achievements for update to authenticated using (public.can_edit_achievement(id)) with check (true);
drop policy if exists achievements_delete on public.achievements;
create policy achievements_delete on public.achievements for delete to authenticated using (public.can_edit_achievement(id));

drop policy if exists achievement_people_read on public.achievement_people;
create policy achievement_people_read on public.achievement_people for select to authenticated using (public.can_see_achievement(achievement_id));
drop policy if exists achievement_people_write on public.achievement_people;
create policy achievement_people_write on public.achievement_people for all to authenticated
  using (public.can_edit_achievement(achievement_id)) with check (public.can_edit_achievement(achievement_id));

grant select, insert, update, delete on public.achievements, public.achievement_people to authenticated;

-- ---------------------------------------------------------------------
-- ตรวจสอบ: verify ยืนยัน · reject ส่งคืนแก้ไข (ต้องมีเหตุผล) · reopen ยกเลิกการยืนยัน
-- ---------------------------------------------------------------------
create or replace function public.achievement_review(p_id uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_note text := left(nullif(trim(p_note), ''), 1000); v_title text;
begin
  if not can_review_achievements() then raise exception 'ตรวจสอบได้เฉพาะผู้ตรวจสอบผลงาน ผู้อำนวยการ หรือผู้ดูแลระบบ' using errcode = '42501'; end if;
  if p_action not in ('verify', 'reject', 'reopen') then raise exception 'คำสั่งไม่ถูกต้อง' using errcode = '22023'; end if;
  if p_action = 'reject' and v_note is null then raise exception 'กรุณาระบุเหตุผลที่ส่งคืน' using errcode = '22023'; end if;
  perform set_config('ach.review', 'on', true);
  update achievements set
    status = case p_action when 'verify' then 'verified' when 'reject' then 'rejected' else 'submitted' end,
    reviewed_by = case when p_action = 'reopen' then null else my_staff_id() end,
    reviewed_at = case when p_action = 'reopen' then null else now() end,
    review_note = case when p_action = 'reopen' then null else v_note end
  where id = p_id returning title into v_title;
  perform set_config('ach.review', 'off', true);
  if v_title is null then raise exception 'ไม่พบผลงาน' using errcode = 'P0002'; end if;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'achievements', p_id::text, 'update',
    format('%s ผลงาน "%s"%s', case p_action when 'verify' then 'ยืนยัน' when 'reject' then 'ส่งคืน' else 'ยกเลิกการยืนยัน' end,
      left(v_title, 120), coalesce(' — ' || v_note, '')));
end $$;

-- ---------------------------------------------------------------------
-- ค้นหานักเรียนเพื่อผูกกับผลงาน (ชื่อ ชั้น เท่านั้น · นักเรียนที่กำลังศึกษาในปีล่าสุด)
-- ---------------------------------------------------------------------
create or replace function public.achievement_student_search(p_q text)
returns table (student_id uuid, prefix text, first_name text, last_name text, class_label text)
language plpgsql stable security definer set search_path = public as $$
declare v_q text := trim(coalesce(p_q, '')); v_year int;
begin
  if not is_staff() then raise exception 'ไม่มีสิทธิ์' using errcode = '42501'; end if;
  if length(v_q) < 2 then return; end if;
  select max(year) into v_year from enrollments;
  return query
    select s.id, s.prefix, s.first_name, s.last_name, (g.code || '/' || c.room)::text
    from students s
    join enrollments e on e.student_id = s.id and e.year = v_year
    join classrooms c on c.id = e.classroom_id
    join grade_levels g on g.code = c.grade
    where s.status = 'studying'
      and (s.first_name || ' ' || s.last_name ilike '%' || v_q || '%' or s.student_code = v_q
        or coalesce(s.nickname, '') ilike v_q)
    order by g.sort, c.room, e.number nulls last
    limit 20;
end $$;

-- ---------------------------------------------------------------------
-- ไฟล์: bucket achievement-files · path <achievement_id>/<ชื่อไฟล์>
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('achievement-files', 'achievement-files', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
    execute 'drop policy if exists achievement_files_read on storage.objects';
    execute $p$create policy achievement_files_read on storage.objects for select to authenticated
      using (bucket_id = 'achievement-files' and exists (select 1 from public.achievements a
        where a.id::text = (storage.foldername(name))[1] and public.can_see_achievement(a.id)))$p$;
    execute 'drop policy if exists achievement_files_write on storage.objects';
    execute $p$create policy achievement_files_write on storage.objects for insert to authenticated
      with check (bucket_id = 'achievement-files' and exists (select 1 from public.achievements a
        where a.id::text = (storage.foldername(name))[1] and public.can_edit_achievement(a.id)))$p$;
    execute 'drop policy if exists achievement_files_delete on storage.objects';
    execute $p$create policy achievement_files_delete on storage.objects for delete to authenticated
      using (bucket_id = 'achievement-files' and exists (select 1 from public.achievements a
        where a.id::text = (storage.foldername(name))[1] and public.can_edit_achievement(a.id)))$p$;
  end if;
end $$;

revoke all on function public.can_review_achievements(), public.can_see_achievement(uuid), public.can_edit_achievement(uuid),
  public.achievement_review(uuid, text, text), public.achievement_student_search(text) from public, anon;
grant execute on function public.can_review_achievements(), public.can_see_achievement(uuid), public.can_edit_achievement(uuid),
  public.achievement_review(uuid, text, text), public.achievement_student_search(text) to authenticated;
revoke all on function public.achievements_before() from public, anon, authenticated;
