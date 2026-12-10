-- =====================================================================
-- ชุมชนแห่งการเรียนรู้ทางวิชาชีพ (PLC Logbook) — ย้ายจากระบบเดิม (GAS) และใช้แบบบันทึก 7 ข้อเป็นแบบทั่วไป
-- 1 ประเด็น · 2 สาเหตุ · 3 ความรู้/หลักการที่นำมาใช้ · 4 กิจกรรมที่ทำ · 5 ผลที่ได้ · 6 การนำผลไปใช้ · 7 รูปภาพ
-- ประเภทหัวข้อ (topic_type) กำหนดคำถามนำในฟอร์ม · วงจร PLC (cycle_step) ไม่บังคับ
-- ครูทุกคนบันทึกได้ · สมาชิกในบันทึกดูได้ · ผอ. / หัวหน้าฝ่ายวิชาการ / ผู้ดูแลระบบ เห็นทั้งหมดและรับรอง
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

create table if not exists public.plc_records (
  id uuid primary key default gen_random_uuid(),
  year integer not null check (year between 2500 and 2700),
  term smallint not null check (term in (1, 2)),
  act_date date not null,
  start_time time,
  end_time time,
  hours numeric(4, 1) check (hours is null or (hours > 0 and hours <= 24)),
  round_no smallint check (round_no is null or round_no between 1 and 99),
  learning_area text check (learning_area is null or length(learning_area) <= 100),
  group_name text not null check (length(trim(group_name)) between 1 and 200),
  title text not null check (length(trim(title)) between 1 and 300),
  topic_type text not null default 'other'
    check (topic_type in ('learning', 'behavior', 'lesson_plan', 'technique', 'assessment', 'supervision', 'innovation', 'other')),
  cycle_step text check (cycle_step in ('problem', 'action', 'reflect')),
  prev_id uuid references public.plc_records(id) on delete set null,
  location text check (location is null or length(location) <= 300),
  -- แบบบันทึก 7 ข้อ
  issue text check (issue is null or length(issue) <= 8000),
  cause text check (cause is null or length(cause) <= 8000),
  principle text check (principle is null or length(principle) <= 8000),
  activity text check (activity is null or length(activity) <= 12000),
  result text check (result is null or length(result) <= 8000),
  application text check (application is null or length(application) <= 8000),
  -- เฉพาะประเภท "ออกแบบแผนการจัดการเรียนรู้" / "การนิเทศภายใน"
  model_staff_id uuid references public.staff(id) on delete set null,
  model_name text check (model_name is null or length(model_name) <= 200),
  subject_label text check (subject_label is null or length(subject_label) <= 200),
  class_label text check (class_label is null or length(class_label) <= 60),
  lesson_topic text check (lesson_topic is null or length(lesson_topic) <= 300),
  plan_check jsonb not null default '{}' check (length(plan_check::text) <= 4000),
  supervision_id uuid references public.supervision_bookings(id) on delete set null,
  -- หลักฐาน: path ใน bucket plc-files หรือ URL (ข้อมูลเดิมจาก Drive)
  plan_file text check (plan_file is null or length(plan_file) <= 2000),
  photos text[] not null default '{}' check (cardinality(photos) <= 6),
  video_url text check (video_url is null or video_url ~ '^https?://\S+$'),
  -- ผู้บันทึกและการรับรอง
  created_by uuid references public.staff(id),
  recorder_position text check (recorder_position is null or length(recorder_position) <= 200),
  status text not null default 'submitted' check (status in ('draft', 'submitted', 'certified')),
  certified_by uuid references public.staff(id),
  certified_at timestamptz,
  -- ข้อมูลจากระบบเดิม
  legacy_id text unique,
  legacy_type text check (legacy_type in ('PLC-1', 'PLC-2', 'PLC-3')),
  legacy_pdf text check (legacy_pdf is null or length(legacy_pdf) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time is null or start_time is null or end_time > start_time)
);
create index if not exists plc_records_term_idx on public.plc_records (year, term, act_date desc);
create index if not exists plc_records_creator_idx on public.plc_records (created_by, act_date desc);
create index if not exists plc_records_group_idx on public.plc_records (group_name, act_date desc);

-- สมาชิกผู้เข้าร่วม · staff_id ว่างได้ (ข้อมูลเดิมที่จับคู่ทะเบียนครูไม่ได้ / บุคคลภายนอก เช่น Expert)
create table if not exists public.plc_members (
  plc_id uuid not null references public.plc_records(id) on delete cascade,
  seq smallint not null check (seq between 1 and 60),
  staff_id uuid references public.staff(id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 200),
  role text check (role is null or length(role) <= 60),
  primary key (plc_id, seq)
);
create index if not exists plc_members_staff_idx on public.plc_members (staff_id);
create unique index if not exists plc_members_staff_uq on public.plc_members (plc_id, staff_id) where staff_id is not null;

-- ---------------------------------------------------------------------
-- สิทธิ์
-- ---------------------------------------------------------------------
-- ผอ. / หัวหน้าฝ่ายวิชาการ / ผู้ดูแลระบบ: เห็นทุกบันทึก แก้ไข และรับรอง
create or replace function public.can_manage_plc() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(saraban_role() = 'director', false) or has_any_role(array['admin'])
    or exists (select 1 from work_groups g where g.name = 'วิชาการ' and g.head_staff_id is not null and g.head_staff_id = my_staff_id())
$$;

create or replace function public.can_see_plc(p_plc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_manage_plc() or exists (select 1 from plc_records r where r.id = p_plc and r.created_by = my_staff_id())
    or exists (select 1 from plc_members m where m.plc_id = p_plc and m.staff_id = my_staff_id())
$$;

-- ผู้บันทึกแก้ไขได้จนกว่าจะรับรอง · ผู้ดูแลแก้ไขได้เสมอ
create or replace function public.can_edit_plc(p_plc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_manage_plc() or exists (select 1 from plc_records r where r.id = p_plc and r.created_by = my_staff_id() and r.status <> 'certified')
$$;

-- ผู้บันทึก = ผู้ใช้ปัจจุบันเสมอ · ภาคเรียน/ปีคำนวณจากวันที่ · ชั่วโมงคำนวณจากเวลา (ถ้าไม่ระบุ)
create or replace function public.plc_records_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_t record;
begin
  if tg_op = 'INSERT' then
    if new.legacy_id is null then new.created_by := my_staff_id(); new.status := case when new.status = 'draft' then 'draft' else 'submitted' end; new.certified_by := null; new.certified_at := null; end if;
  else
    new.created_by := old.created_by; new.legacy_id := old.legacy_id; new.created_at := old.created_at;
    -- การรับรองเปลี่ยนได้ทาง plc_certify เท่านั้น
    if current_setting('plc.certify', true) is distinct from 'on' then
      new.certified_by := old.certified_by; new.certified_at := old.certified_at;
      new.status := case when old.status = 'certified' then 'certified' when new.status = 'draft' then 'draft' else 'submitted' end;
    end if;
    new.updated_at := now();
  end if;
  if new.legacy_id is null or tg_op = 'UPDATE' then
    select t.year, t.term into v_t from term_of_date(new.act_date) t;
    new.year := v_t.year; new.term := v_t.term;
  end if;
  if new.hours is null and new.start_time is not null and new.end_time is not null then
    new.hours := round(extract(epoch from new.end_time - new.start_time) / 3600.0 * 2) / 2;
    if new.hours <= 0 then new.hours := null; end if;
  end if;
  if new.act_date < date '2015-01-01' or new.act_date > current_date + 366 then
    raise exception 'วันที่จัดกิจกรรมไม่ถูกต้อง (ใช้ปี พ.ศ. ในปฏิทิน)' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists plc_records_before on public.plc_records;
create trigger plc_records_before before insert or update on public.plc_records for each row execute function public.plc_records_before();

alter table public.plc_records enable row level security;
alter table public.plc_members enable row level security;

drop policy if exists plc_records_read on public.plc_records;
create policy plc_records_read on public.plc_records for select to authenticated using (public.can_see_plc(id));
drop policy if exists plc_records_insert on public.plc_records;
create policy plc_records_insert on public.plc_records for insert to authenticated with check (public.is_staff() and legacy_id is null);
drop policy if exists plc_records_update on public.plc_records;
create policy plc_records_update on public.plc_records for update to authenticated using (public.can_edit_plc(id)) with check (true);
drop policy if exists plc_records_delete on public.plc_records;
create policy plc_records_delete on public.plc_records for delete to authenticated using (public.can_edit_plc(id));

drop policy if exists plc_members_read on public.plc_members;
create policy plc_members_read on public.plc_members for select to authenticated using (public.can_see_plc(plc_id));
drop policy if exists plc_members_write on public.plc_members;
create policy plc_members_write on public.plc_members for all to authenticated
  using (public.can_edit_plc(plc_id)) with check (public.can_edit_plc(plc_id));

grant select, insert, update, delete on public.plc_records, public.plc_members to authenticated;

-- ---------------------------------------------------------------------
-- รับรองบันทึก (ผอ. / หัวหน้าฝ่ายวิชาการ / ผู้ดูแลระบบ) · p_on = false ยกเลิกการรับรอง
-- ---------------------------------------------------------------------
create or replace function public.plc_certify(p_plc uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_plc() then raise exception 'รับรองได้เฉพาะผู้อำนวยการ หัวหน้าฝ่ายวิชาการ หรือผู้ดูแลระบบ' using errcode = '42501'; end if;
  perform set_config('plc.certify', 'on', true);
  update plc_records set status = case when p_on then 'certified' else 'submitted' end,
    certified_by = case when p_on then my_staff_id() end, certified_at = case when p_on then now() end
  where id = p_plc and (p_on or status = 'certified');
  if not found then raise exception 'ไม่พบบันทึก' using errcode = 'P0002'; end if;
  perform set_config('plc.certify', 'off', true);
end $$;

-- ---------------------------------------------------------------------
-- ชั่วโมง PLC รายคน (นับจากรายชื่อสมาชิกที่จับคู่ทะเบียนครู) · ครูเห็นเฉพาะของตนเอง
-- ---------------------------------------------------------------------
create or replace function public.plc_hours(p_year integer, p_term smallint default null)
returns table (staff_id uuid, sessions bigint, hours numeric)
language sql stable security definer set search_path = public as $$
  select m.staff_id, count(distinct r.id), coalesce(sum(r.hours), 0)
  from plc_records r join plc_members m on m.plc_id = r.id
  where m.staff_id is not null and r.status <> 'draft' and r.year = p_year and (p_term is null or r.term = p_term)
    and (can_manage_plc() or m.staff_id = my_staff_id())
  group by m.staff_id
$$;

-- ---------------------------------------------------------------------
-- นำเข้าจากระบบเดิม (ผอ./ผู้ดูแลระบบ) · นำเข้าซ้ำได้ (legacy_id เดิมปรับปรุงเนื้อหา ไม่แตะการรับรอง)
-- p = [{legacy_id, legacy_type, created_by, act_date, start_time, end_time, hours, round_no, learning_area, group_name, title,
--       topic_type, cycle_step, location, issue, cause, principle, activity, result, application, model_staff_id, model_name,
--       subject_label, class_label, lesson_topic, plan_file, photos[], video_url, legacy_pdf, created_at,
--       members:[{staff_id, name, role}]}]
-- ---------------------------------------------------------------------
create or replace function public.plc_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; m jsonb; v_id uuid; v_new int := 0; v_upd int := 0; v_ins boolean; v_seq int; v_t record; v_d date;
begin
  if not (is_director() or has_any_role(array['admin'])) then
    raise exception 'นำเข้าได้เฉพาะผู้อำนวยการหรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  for r in select * from jsonb_array_elements(p) loop
    v_d := (r ->> 'act_date')::date;
    select t.year, t.term into v_t from term_of_date(v_d) t;
    insert into plc_records as x (legacy_id, legacy_type, created_by, year, term, act_date, start_time, end_time, hours, round_no,
      learning_area, group_name, title, topic_type, cycle_step, location, issue, cause, principle, activity, result, application,
      model_staff_id, model_name, subject_label, class_label, lesson_topic, plan_file, photos, video_url, legacy_pdf, status, created_at)
    values (r ->> 'legacy_id', nullif(r ->> 'legacy_type', ''), nullif(r ->> 'created_by', '')::uuid, v_t.year, v_t.term, v_d,
      nullif(r ->> 'start_time', '')::time, nullif(r ->> 'end_time', '')::time,
      case when (r ->> 'hours') ~ '^\d+(\.\d+)?$' and (r ->> 'hours')::numeric between 0.5 and 24 then round((r ->> 'hours')::numeric, 1) end,
      case when (r ->> 'round_no') ~ '^\d{1,2}$' and (r ->> 'round_no')::int between 1 and 99 then (r ->> 'round_no')::smallint end,
      nullif(trim(r ->> 'learning_area'), ''), left(coalesce(nullif(trim(r ->> 'group_name'), ''), '-'), 200),
      left(coalesce(nullif(trim(r ->> 'title'), ''), '-'), 300), coalesce(nullif(r ->> 'topic_type', ''), 'other'), nullif(r ->> 'cycle_step', ''),
      left(nullif(trim(r ->> 'location'), ''), 300), left(nullif(trim(r ->> 'issue'), ''), 8000), left(nullif(trim(r ->> 'cause'), ''), 8000),
      left(nullif(trim(r ->> 'principle'), ''), 8000), left(nullif(trim(r ->> 'activity'), ''), 12000),
      left(nullif(trim(r ->> 'result'), ''), 8000), left(nullif(trim(r ->> 'application'), ''), 8000),
      nullif(r ->> 'model_staff_id', '')::uuid, left(nullif(trim(r ->> 'model_name'), ''), 200), left(nullif(trim(r ->> 'subject_label'), ''), 200),
      left(nullif(trim(r ->> 'class_label'), ''), 60), left(nullif(trim(r ->> 'lesson_topic'), ''), 300),
      case when r ->> 'plan_file' ~ '^https://' then left(r ->> 'plan_file', 2000) end,
      coalesce((select array_agg(left(x, 2000)) from (select jsonb_array_elements_text(coalesce(r -> 'photos', '[]')) x limit 6) s where x ~ '^https://'), '{}'),
      case when r ->> 'video_url' ~ '^https?://\S+$' then r ->> 'video_url' end,
      case when r ->> 'legacy_pdf' ~ '^https://' then left(r ->> 'legacy_pdf', 2000) end,
      'submitted', coalesce(nullif(r ->> 'created_at', '')::timestamptz, now()))
    on conflict (legacy_id) do update set act_date = excluded.act_date, start_time = excluded.start_time, end_time = excluded.end_time,
      hours = excluded.hours, round_no = excluded.round_no, learning_area = excluded.learning_area, group_name = excluded.group_name,
      title = excluded.title, topic_type = excluded.topic_type, cycle_step = excluded.cycle_step, location = excluded.location,
      issue = excluded.issue, cause = excluded.cause, principle = excluded.principle, activity = excluded.activity, result = excluded.result,
      application = excluded.application, model_staff_id = excluded.model_staff_id, model_name = excluded.model_name,
      subject_label = excluded.subject_label, class_label = excluded.class_label, lesson_topic = excluded.lesson_topic,
      plan_file = excluded.plan_file, photos = excluded.photos, video_url = excluded.video_url, legacy_pdf = excluded.legacy_pdf
    returning id, (xmax = 0) into v_id, v_ins;
    if v_ins then v_new := v_new + 1; else v_upd := v_upd + 1; end if;
    delete from plc_members where plc_id = v_id;
    v_seq := 0;
    for m in select * from jsonb_array_elements(coalesce(r -> 'members', '[]')) loop
      continue when coalesce(trim(m ->> 'name'), '') = '' or v_seq >= 60;
      v_seq := v_seq + 1;
      insert into plc_members (plc_id, seq, staff_id, name, role)
      values (v_id, v_seq, nullif(m ->> 'staff_id', '')::uuid, left(trim(m ->> 'name'), 200), left(nullif(trim(m ->> 'role'), ''), 60))
      on conflict (plc_id, staff_id) where staff_id is not null do nothing;
    end loop;
  end loop;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'plc_records', 'plc_import', 'insert', format('นำเข้าบันทึก PLC จากระบบเดิม ใหม่ %s ปรับปรุง %s', v_new, v_upd));
  return jsonb_build_object('inserted', v_new, 'updated', v_upd);
end $$;

-- ---------------------------------------------------------------------
-- ไฟล์: bucket plc-files · path <plc_id>/<ชื่อไฟล์> · อ่านได้เมื่อเห็นบันทึก
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('plc-files', 'plc-files', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
    on conflict (id) do nothing;
    execute 'drop policy if exists plc_files_read on storage.objects';
    execute $p$create policy plc_files_read on storage.objects for select to authenticated
      using (bucket_id = 'plc-files' and exists (select 1 from public.plc_records r
        where r.id::text = (storage.foldername(name))[1] and public.can_see_plc(r.id)))$p$;
    execute 'drop policy if exists plc_files_write on storage.objects';
    execute $p$create policy plc_files_write on storage.objects for insert to authenticated
      with check (bucket_id = 'plc-files' and exists (select 1 from public.plc_records r
        where r.id::text = (storage.foldername(name))[1] and public.can_edit_plc(r.id)))$p$;
    execute 'drop policy if exists plc_files_delete on storage.objects';
    execute $p$create policy plc_files_delete on storage.objects for delete to authenticated
      using (bucket_id = 'plc-files' and exists (select 1 from public.plc_records r
        where r.id::text = (storage.foldername(name))[1] and public.can_edit_plc(r.id)))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- สิทธิ์เรียกฟังก์ชัน
-- ---------------------------------------------------------------------
revoke all on function public.can_manage_plc(), public.can_see_plc(uuid), public.can_edit_plc(uuid),
  public.plc_certify(uuid, boolean), public.plc_hours(integer, smallint), public.plc_import(jsonb) from public, anon;
grant execute on function public.can_manage_plc(), public.can_see_plc(uuid), public.can_edit_plc(uuid),
  public.plc_certify(uuid, boolean), public.plc_hours(integer, smallint), public.plc_import(jsonb) to authenticated;
revoke all on function public.plc_records_before() from public, anon, authenticated;
