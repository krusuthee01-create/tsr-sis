-- =====================================================================
-- ส่งงานครู (แกนกลาง "ส่ง → ตรวจ → อนุมัติ/ส่งคืนแก้ไข") — เริ่มจาก แผนการจัดการเรียนรู้ และ บันทึกหลังสอน
-- ระบบที่จะย้ายจาก GAS ภายหลัง (สื่อการสอน งานวิจัย ฯลฯ) เพิ่มเป็น kind ใหม่ในตารางเดียวกันได้
-- ไฟล์อยู่ใน Google Drive ของโรงเรียน (การเชื่อมต่อเดียวกับสารบรรณ) ฐานข้อมูลเก็บเฉพาะรหัสไฟล์
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

create table if not exists public.work_submissions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('lesson_plan', 'post_teaching')),
  staff_id uuid not null references public.staff(id),
  year integer not null check (year between 2500 and 2700),
  term smallint not null check (term in (1, 2)),
  learning_area text,
  subject_code text,
  title text not null check (length(trim(title)) between 1 and 300),   -- รายวิชา / หน่วย / แผนที่
  grade_label text,                                                      -- ป.1–ป.6 / อ.1–อ.3
  note text,
  status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'returned')),
  review jsonb not null default '{}',     -- {strength, development, suggestion} หรือ {suggestion} ของบันทึกหลังสอน · ข้อมูลเก่ามี eval1..eval8
  reviewed_by uuid references public.staff(id),
  reviewed_by_name text,
  reviewed_at timestamptz,
  submitted_at timestamptz,
  legacy_id text unique,                  -- รหัสจากระบบ GAS เดิม (นำเข้าซ้ำได้ไม่ซ้ำแถว)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_submissions_staff_idx on public.work_submissions (staff_id, kind, year, term);
create index if not exists work_submissions_list_idx on public.work_submissions (kind, year, term, status, submitted_at desc);

create table if not exists public.work_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.work_submissions(id) on delete cascade,
  staff_id uuid not null references public.staff(id),      -- เจ้าของงาน (ใช้ใน RLS ไม่ต้อง join)
  drive_file_id text unique,          -- ไฟล์ที่อัปโหลดผ่านระบบนี้
  external_url text,                  -- ไฟล์เดิมจากระบบ GAS (เปิดลิงก์ Google Drive ตรง)
  name text not null,
  size bigint,
  created_at timestamptz not null default now(),
  check (drive_file_id is not null or external_url is not null)
);
create index if not exists work_files_sub_idx on public.work_files (submission_id, created_at);

create table if not exists public.work_events (
  id bigint generated always as identity primary key,
  submission_id uuid not null references public.work_submissions(id) on delete cascade,
  owner_id uuid not null references public.staff(id),      -- เจ้าของงาน (ใช้ใน RLS)
  actor_id uuid references public.staff(id),
  actor_name text,
  action text not null check (action in ('submit', 'resubmit', 'approve', 'return', 'file', 'unfile')),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists work_events_sub_idx on public.work_events (submission_id, created_at);

-- ผู้ตรวจ/อนุมัติ = ผอ. (ตามระบบเดิม) — เปลี่ยนที่ฟังก์ชันนี้ที่เดียวถ้าจะให้หัวหน้าวิชาการตรวจด้วย
create or replace function public.can_review_work() returns boolean
language sql stable security definer set search_path = public as $$
  select is_director()
$$;

-- ผู้เห็นงานของครูทุกคน: ผอ. ผู้บริหาร ผู้ดูแลระบบ วิชาการ
create or replace function public.can_view_all_work() returns boolean
language sql stable security definer set search_path = public as $$
  select is_director() or has_any_role(array['admin', 'executive', 'academic'])
$$;

-- ---------------------------------------------------------------------
-- ครูสร้าง/แก้ไขรายละเอียดงาน (ได้ร่างก่อน — เปลี่ยนเป็น "รอตรวจ" เมื่อแนบไฟล์สำเร็จ)
-- ---------------------------------------------------------------------
create or replace function public.work_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_me uuid := my_staff_id(); v_id uuid := p_id; v_status text; v_owner uuid;
begin
  if v_me is null then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  if coalesce(trim(p ->> 'title'), '') = '' then raise exception 'กรุณาระบุรายวิชา/หน่วยการเรียนรู้' using errcode = '22023'; end if;
  if v_id is null then
    insert into work_submissions (kind, staff_id, year, term, learning_area, subject_code, title, grade_label, note)
    values (p ->> 'kind', v_me, (p ->> 'year')::int, (p ->> 'term')::smallint, nullif(trim(p ->> 'learning_area'), ''),
      nullif(trim(p ->> 'subject_code'), ''), trim(p ->> 'title'), nullif(trim(p ->> 'grade_label'), ''), nullif(trim(p ->> 'note'), ''))
    returning id into v_id;
  else
    select staff_id, status into v_owner, v_status from work_submissions where id = v_id for update;
    if v_owner is null or v_owner <> v_me then raise exception 'แก้ไขได้เฉพาะงานของตนเอง' using errcode = '42501'; end if;
    if v_status = 'approved' then raise exception 'งานนี้อนุมัติแล้ว แก้ไขไม่ได้' using errcode = '22023'; end if;
    update work_submissions set learning_area = nullif(trim(p ->> 'learning_area'), ''), subject_code = nullif(trim(p ->> 'subject_code'), ''),
      title = trim(p ->> 'title'), grade_label = nullif(trim(p ->> 'grade_label'), ''), note = nullif(trim(p ->> 'note'), ''),
      year = coalesce((p ->> 'year')::int, year), term = coalesce((p ->> 'term')::smallint, term), updated_at = now()
    where id = v_id;
  end if;
  return v_id;
end $$;

-- อัปโหลดไฟล์เพิ่มได้หรือไม่ (เจ้าของ และงานยังไม่อนุมัติ)
create or replace function public.work_can_upload(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from work_submissions where id = p_id and staff_id = my_staff_id() and status <> 'approved')
$$;

-- บันทึกไฟล์ที่อัปโหลดเข้า Drive แล้ว (เรียกจากเซิร์ฟเวอร์ด้วย service role หลังตรวจ metadata ของไฟล์)
-- ร่าง/ส่งคืนแก้ไข → รอตรวจ
create or replace function public.work_add_file(p_id uuid, p_drive_file_id text, p_name text, p_size bigint, p_actor uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_sub work_submissions; v_file uuid; v_name text;
begin
  select * into v_sub from work_submissions where id = p_id for update;
  if v_sub.id is null or v_sub.staff_id <> p_actor then raise exception 'ไม่พบงานนี้' using errcode = '42501'; end if;
  if v_sub.status = 'approved' then raise exception 'งานนี้อนุมัติแล้ว' using errcode = '22023'; end if;
  insert into work_files (submission_id, staff_id, drive_file_id, name, size) values (p_id, v_sub.staff_id, p_drive_file_id, p_name, p_size)
  returning id into v_file;
  select coalesce(prefix, '') || first_name || ' ' || last_name into v_name from staff where id = p_actor;
  if v_sub.status in ('draft', 'returned') then
    update work_submissions set status = 'pending', submitted_at = case when v_sub.status = 'draft' then now() else submitted_at end, updated_at = now()
    where id = p_id;
    insert into work_events (submission_id, owner_id, actor_id, actor_name, action, note)
    values (p_id, v_sub.staff_id, p_actor, v_name, case when v_sub.status = 'draft' then 'submit' else 'resubmit' end, p_name);
  else
    insert into work_events (submission_id, owner_id, actor_id, actor_name, action, note) values (p_id, v_sub.staff_id, p_actor, v_name, 'file', p_name);
  end if;
  return v_file;
end $$;

-- ลบไฟล์ (เจ้าของ ก่อนอนุมัติ และต้องเหลืออย่างน้อย 1 ไฟล์ถ้าส่งแล้ว) — คืนรหัสไฟล์ใน Drive ให้เซิร์ฟเวอร์ลบต่อ
create or replace function public.work_remove_file(p_file uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_f work_files; v_sub work_submissions;
begin
  select * into v_f from work_files where id = p_file;
  select * into v_sub from work_submissions where id = v_f.submission_id for update;
  if v_sub.id is null or v_sub.staff_id <> my_staff_id() then raise exception 'ลบได้เฉพาะไฟล์ของตนเอง' using errcode = '42501'; end if;
  if v_sub.status = 'approved' then raise exception 'งานนี้อนุมัติแล้ว ลบไฟล์ไม่ได้' using errcode = '22023'; end if;
  if v_sub.status <> 'draft' and (select count(*) from work_files where submission_id = v_sub.id) <= 1 then
    raise exception 'ต้องมีไฟล์อย่างน้อย 1 ไฟล์ (อัปโหลดไฟล์ใหม่ก่อนแล้วจึงลบไฟล์เดิม)' using errcode = '22023';
  end if;
  delete from work_files where id = p_file;
  insert into work_events (submission_id, owner_id, actor_id, actor_name, action, note)
  values (v_sub.id, v_sub.staff_id, v_sub.staff_id, current_staff_name(), 'unfile', v_f.name);
  return v_f.drive_file_id;
end $$;

-- ลบงาน: เจ้าของ (ก่อนอนุมัติ) หรือผู้ตรวจ — คืนรหัสไฟล์ใน Drive ให้เซิร์ฟเวอร์ลบต่อ
create or replace function public.work_delete(p_id uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_sub work_submissions; v_files text[];
begin
  select * into v_sub from work_submissions where id = p_id for update;
  if v_sub.id is null then raise exception 'ไม่พบงานนี้' using errcode = 'P0002'; end if;
  if not (can_review_work() or (v_sub.staff_id = my_staff_id() and v_sub.status <> 'approved')) then
    raise exception 'ไม่มีสิทธิ์ลบงานนี้' using errcode = '42501';
  end if;
  select coalesce(array_agg(drive_file_id) filter (where drive_file_id is not null), '{}') into v_files from work_files where submission_id = p_id;
  delete from work_submissions where id = p_id;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'work_submissions', p_id::text, 'delete', v_sub.title);
  return v_files;
end $$;

-- ผอ. ตรวจ: approved = อนุมัติ · returned = ส่งคืนแก้ไข · pending = กลับเป็นรอตรวจ
create or replace function public.work_review(p_id uuid, p_status text, p_review jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_sub work_submissions; v_me uuid := my_staff_id(); v_name text := current_staff_name();
begin
  if not can_review_work() then raise exception 'ตรวจงานได้เฉพาะผู้อำนวยการ' using errcode = '42501'; end if;
  if p_status not in ('approved', 'returned', 'pending') then raise exception 'ผลการพิจารณาไม่ถูกต้อง' using errcode = '22023'; end if;
  select * into v_sub from work_submissions where id = p_id for update;
  if v_sub.id is null or v_sub.status = 'draft' then raise exception 'ไม่พบงานนี้' using errcode = 'P0002'; end if;
  if p_status = 'returned' and coalesce(trim(p_review ->> 'suggestion'), '') = '' and coalesce(trim(p_review ->> 'development'), '') = '' then
    raise exception 'กรุณาระบุสิ่งที่ต้องแก้ไข เพื่อให้ครูปรับปรุงได้' using errcode = '22023';
  end if;
  update work_submissions set status = p_status,
    review = (review - 'strength' - 'development' - 'suggestion') || jsonb_strip_nulls(jsonb_build_object(
      'strength', nullif(trim(p_review ->> 'strength'), ''), 'development', nullif(trim(p_review ->> 'development'), ''),
      'suggestion', nullif(trim(p_review ->> 'suggestion'), ''))),
    reviewed_by = case when p_status = 'pending' then null else v_me end,
    reviewed_by_name = case when p_status = 'pending' then null else v_name end,
    reviewed_at = case when p_status = 'pending' then null else now() end,
    updated_at = now()
  where id = p_id;
  if p_status <> 'pending' then
    insert into work_events (submission_id, owner_id, actor_id, actor_name, action, note)
    values (p_id, v_sub.staff_id, v_me, v_name, case when p_status = 'approved' then 'approve' else 'return' end,
      nullif(trim(coalesce(p_review ->> 'suggestion', p_review ->> 'development')), ''));
  end if;
  return v_sub.staff_id;
end $$;

-- นำเข้าข้อมูลจากระบบ GAS เดิม (ผอ./ผู้ดูแลระบบ) — p = [{legacy_id, kind, staff_id, year, term, ...}]
-- แถวที่มี legacy_id อยู่แล้วจะปรับปรุงสถานะ/ผลตรวจ (นำเข้าซ้ำได้)
create or replace function public.work_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_id uuid; v_new int := 0; v_upd int := 0; v_inserted boolean;
begin
  if not (is_director() or has_any_role(array['admin'])) then
    raise exception 'นำเข้าได้เฉพาะผู้อำนวยการหรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  for r in select * from jsonb_array_elements(p) loop
    insert into work_submissions as w (kind, staff_id, year, term, learning_area, subject_code, title, grade_label, status, review,
      reviewed_by_name, reviewed_at, submitted_at, created_at, legacy_id)
    values (r ->> 'kind', (r ->> 'staff_id')::uuid, (r ->> 'year')::int, (r ->> 'term')::smallint, nullif(r ->> 'learning_area', ''),
      nullif(r ->> 'subject_code', ''), left(coalesce(nullif(trim(r ->> 'title'), ''), '-'), 300), nullif(r ->> 'grade_label', ''),
      r ->> 'status', coalesce(r -> 'review', '{}'), nullif(r ->> 'reviewed_by_name', ''), nullif(r ->> 'reviewed_at', '')::timestamptz,
      (r ->> 'submitted_at')::timestamptz, (r ->> 'submitted_at')::timestamptz, r ->> 'legacy_id')
    on conflict (legacy_id) do update set status = excluded.status, review = excluded.review,
      reviewed_by_name = excluded.reviewed_by_name, reviewed_at = excluded.reviewed_at, updated_at = now()
    returning id, (xmax = 0) into v_id, v_inserted;
    if v_inserted then
      v_new := v_new + 1;
      if coalesce(r ->> 'file_url', '') <> '' then
        insert into work_files (submission_id, staff_id, external_url, name, created_at)
        values (v_id, (r ->> 'staff_id')::uuid, r ->> 'file_url', coalesce(nullif(r ->> 'file_name', ''), 'ไฟล์'), (r ->> 'submitted_at')::timestamptz);
      end if;
    else
      v_upd := v_upd + 1;
    end if;
  end loop;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'work_submissions', 'import', 'insert', format('นำเข้าจากระบบเดิม ใหม่ %s ปรับปรุง %s', v_new, v_upd));
  return jsonb_build_object('inserted', v_new, 'updated', v_upd);
end $$;

-- ---------------------------------------------------------------------
-- สิทธิ์ (RLS) — คำนวณสิทธิ์ครั้งเดียวต่อคำสั่ง (รูปแบบเดียวกับ 0021)
-- ---------------------------------------------------------------------
alter table public.work_submissions enable row level security;
alter table public.work_files enable row level security;
alter table public.work_events enable row level security;

drop policy if exists work_submissions_read on public.work_submissions;
create policy work_submissions_read on public.work_submissions for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.can_view_all_work()));
drop policy if exists work_files_read on public.work_files;
create policy work_files_read on public.work_files for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.can_view_all_work()));
drop policy if exists work_events_read on public.work_events;
create policy work_events_read on public.work_events for select to authenticated
  using (owner_id = (select public.my_staff_id()) or (select public.can_view_all_work()));

grant select on public.work_submissions, public.work_files, public.work_events to authenticated;
grant select, insert, update, delete on public.work_submissions, public.work_files, public.work_events to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
-- บันทึกไฟล์ได้เฉพาะเซิร์ฟเวอร์ (หลังตรวจว่าไฟล์ใน Drive เป็นของงานนี้จริง)
revoke execute on function public.work_add_file(uuid, text, text, bigint, uuid) from authenticated;
grant execute on function public.work_add_file(uuid, text, text, bigint, uuid) to service_role;
