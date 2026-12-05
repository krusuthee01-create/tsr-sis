-- =====================================================================
-- ติดตามงาน (ผอ. มอบหมาย/ติดตามงานครู) · ปฏิทินโรงเรียน · บันทึกการปฏิบัติงานของครู
-- ไฟล์นี้รันซ้ำได้
-- ผอ. = staff.saraban_role = 'director' (ตั้งในระบบสารบรรณ) เป็นผู้มอบหมายงานคนเดียว
-- =====================================================================

create or replace function public.is_director() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(saraban_role() = 'director', false)
$$;

-- 4 ฝ่ายตามโครงสร้างโรงเรียน พร้อมหัวหน้าฝ่าย
create table if not exists public.work_groups (
  id serial primary key,
  name text not null unique,
  head_staff_id uuid references public.staff(id) on delete set null,
  sort smallint not null default 0
);
insert into public.work_groups (name, sort) values ('วิชาการ', 1), ('งบประมาณ', 2), ('บุคคล', 3), ('บริหารทั่วไป', 4)
on conflict (name) do nothing;
-- หัวหน้าฝ่ายตามที่โรงเรียนแจ้ง (ตั้งเฉพาะฝ่ายที่ยังไม่มีหัวหน้า)
update public.work_groups g set head_staff_id = s.id
from public.staff s, (values ('วิชาการ', 'กรวรรณ', 'กาบทุม'), ('งบประมาณ', 'นุสรา', 'คำผัด'),
                             ('บุคคล', 'วลัยลักษณ์', 'ร่องพืช'), ('บริหารทั่วไป', 'กิตตินันท์', 'ศรียงค์')) h(grp, fn, ln)
where g.name = h.grp and g.head_staff_id is null and s.first_name = h.fn and s.last_name = h.ln and s.active;

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  detail text,
  group_id integer references public.work_groups(id) on delete set null,
  priority text not null default 'normal' check (priority in ('normal', 'urgent')),
  due_date date,
  source_book_id uuid references public.saraban_books(id) on delete set null,   -- หนังสือต้นเรื่องในสารบรรณ (ถ้ามี)
  cancelled boolean not null default false,
  created_by uuid references public.staff(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_due_idx on public.tasks (due_date) where not cancelled;
create index if not exists tasks_book_idx on public.tasks (source_book_id);

create table if not exists public.task_assignees (
  task_id uuid not null references public.tasks(id) on delete cascade,
  staff_id uuid not null references public.staff(id),
  status text not null default 'todo' check (status in ('todo', 'doing', 'blocked', 'done')),
  progress smallint not null default 0 check (progress between 0 and 100),
  done_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (task_id, staff_id)
);
create index if not exists task_assignees_staff_idx on public.task_assignees (staff_id);

create table if not exists public.task_updates (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  staff_id uuid not null references public.staff(id),
  status text check (status in ('todo', 'doing', 'blocked', 'done')),
  progress smallint check (progress between 0 and 100),
  note text,
  files text[] not null default '{}',        -- path ใน bucket work-files
  created_at timestamptz not null default now()
);
create index if not exists task_updates_task_idx on public.task_updates (task_id, created_at);

-- ปฏิทินโรงเรียน: กิจกรรม ประชุม เวร กำหนดส่ง วันหยุด
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  detail text,
  kind text not null default 'activity' check (kind in ('activity', 'meeting', 'duty', 'deadline', 'holiday')),
  starts_on date not null,
  ends_on date not null,
  start_time time,
  end_time time,
  place text,
  group_id integer references public.work_groups(id) on delete set null,
  staff_ids uuid[] not null default '{}',   -- ผู้เกี่ยวข้อง/ผู้อยู่เวร (ว่าง = ทุกคน)
  created_by uuid references public.staff(id),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists calendar_events_date_idx on public.calendar_events (starts_on, ends_on);

-- บันทึกการปฏิบัติงานของครู (ใช้เป็นหลักฐาน วPA)
create table if not exists public.work_logs (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  log_date date not null,
  category text not null check (category in ('teaching', 'assigned', 'development', 'plc', 'duty', 'other')),
  detail text not null check (length(trim(detail)) between 1 and 2000),
  hours numeric(4,1) check (hours > 0 and hours <= 24),
  task_id uuid references public.tasks(id) on delete set null,
  files text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_logs_staff_date_idx on public.work_logs (staff_id, log_date);

-- เป็นผู้รับผิดชอบงานนี้หรือไม่ (security definer: ใช้ใน policy ของ task_assignees เองได้โดยไม่วนซ้ำ)
create or replace function public.is_task_member(p_task uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from task_assignees where task_id = p_task and staff_id = my_staff_id())
$$;

-- ---------------------------------------------------------------------
-- ผอ. สร้าง/แก้ไขงาน
-- ---------------------------------------------------------------------
create or replace function public.save_task(p_id uuid, p_title text, p_detail text, p_group integer, p_priority text,
  p_due date, p_staff uuid[], p_source_book uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id; v_new uuid[];
begin
  if not is_director() then
    raise exception 'มอบหมายงานได้เฉพาะผู้อำนวยการ' using errcode = '42501';
  end if;
  if coalesce(array_length(p_staff, 1), 0) = 0 then
    raise exception 'กรุณาเลือกผู้รับผิดชอบอย่างน้อย 1 คน' using errcode = '22023';
  end if;
  if v_id is null then
    insert into tasks (title, detail, group_id, priority, due_date, source_book_id, created_by)
    values (trim(p_title), nullif(trim(p_detail), ''), p_group, coalesce(p_priority, 'normal'), p_due, p_source_book, my_staff_id())
    returning id into v_id;
  else
    update tasks set title = trim(p_title), detail = nullif(trim(p_detail), ''), group_id = p_group,
      priority = coalesce(p_priority, 'normal'), due_date = p_due, updated_at = now()
    where id = v_id;
    if not found then raise exception 'ไม่พบงานนี้' using errcode = 'P0002'; end if;
    -- คนที่ถูกเอาออก: ลบเฉพาะคนที่ยังไม่ได้รายงานงาน (คนที่รายงานแล้วคงไว้เป็นประวัติ)
    delete from task_assignees a where a.task_id = v_id and not (a.staff_id = any(p_staff))
      and not exists (select 1 from task_updates u where u.task_id = v_id and u.staff_id = a.staff_id);
  end if;
  select coalesce(array_agg(s), '{}') into v_new from unnest(p_staff) s
  where not exists (select 1 from task_assignees a where a.task_id = v_id and a.staff_id = s);
  insert into task_assignees (task_id, staff_id) select v_id, s from unnest(v_new) s
  on conflict do nothing;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'tasks', v_id::text, case when p_id is null then 'insert' else 'update' end, trim(p_title));
  return jsonb_build_object('id', v_id, 'new_staff', to_jsonb(v_new));
end $$;

create or replace function public.cancel_task(p_id uuid, p_cancel boolean default true)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_director() then
    raise exception 'ยกเลิกงานได้เฉพาะผู้อำนวยการ' using errcode = '42501';
  end if;
  update tasks set cancelled = p_cancel, updated_at = now() where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- ครูรายงานความคืบหน้า (ครูกด "เสร็จแล้ว" ได้เลย ไม่ต้องรอ ผอ. ตรวจรับ)
-- ---------------------------------------------------------------------
create or replace function public.report_task(p_task uuid, p_status text, p_progress smallint, p_note text, p_files text[] default '{}')
returns void
language plpgsql security definer set search_path = public as $$
declare v_staff uuid := my_staff_id(); v_progress smallint;
begin
  if not exists (select 1 from task_assignees where task_id = p_task and staff_id = v_staff) then
    raise exception 'รายงานได้เฉพาะผู้รับผิดชอบงานนี้' using errcode = '42501';
  end if;
  if exists (select 1 from tasks where id = p_task and cancelled) then
    raise exception 'งานนี้ถูกยกเลิกแล้ว' using errcode = '22023';
  end if;
  if p_status not in ('todo', 'doing', 'blocked', 'done') then
    raise exception 'สถานะไม่ถูกต้อง' using errcode = '22023';
  end if;
  if p_status = 'blocked' and coalesce(trim(p_note), '') = '' then
    raise exception 'กรุณาระบุปัญหาที่ติดขัด เพื่อให้ ผอ. ช่วยได้' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(p_files, '{}')) f where split_part(f, '/', 1) <> v_staff::text) then
    raise exception 'ไฟล์แนบไม่ถูกต้อง' using errcode = '22023';
  end if;
  v_progress := case when p_status = 'done' then 100 else least(greatest(coalesce(p_progress, 0), 0), 100) end;
  insert into task_updates (task_id, staff_id, status, progress, note, files)
  values (p_task, v_staff, p_status, v_progress, nullif(trim(p_note), ''), coalesce(p_files, '{}'));
  update task_assignees set status = p_status, progress = v_progress, updated_at = now(),
    done_at = case when p_status = 'done' then coalesce(done_at, now()) else null end
  where task_id = p_task and staff_id = v_staff;
end $$;

-- ผอ. แสดงความเห็นในงาน (ไม่เปลี่ยนสถานะของครู)
create or replace function public.comment_task(p_task uuid, p_note text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_director() or is_task_member(p_task)) then
    raise exception 'ไม่มีสิทธิ์ในงานนี้' using errcode = '42501';
  end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'กรุณาพิมพ์ข้อความ' using errcode = '22023'; end if;
  insert into task_updates (task_id, staff_id, note) values (p_task, my_staff_id(), trim(p_note));
end $$;

-- รายชื่อ ผอ. สำหรับแจ้งเตือนเมื่อครูรายงานติดปัญหา/เสร็จงาน
create or replace function public.task_director_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from staff where saraban_role = 'director' and active
$$;

-- ภาพรวมของ ผอ.: งานรายครู
create or replace function public.task_workload(p_from date default null)
returns table (staff_id uuid, name text, open_tasks integer, overdue integer, done_tasks integer, blocked integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_director() then raise exception 'เฉพาะผู้อำนวยการ' using errcode = '42501'; end if;
  return query
    select s.id, coalesce(s.prefix, '') || s.first_name || ' ' || s.last_name,
      count(*) filter (where a.status <> 'done')::int,
      count(*) filter (where a.status <> 'done' and t.due_date < today_th())::int,
      count(*) filter (where a.status = 'done')::int,
      count(*) filter (where a.status = 'blocked')::int
    from task_assignees a join tasks t on t.id = a.task_id and not t.cancelled
    join staff s on s.id = a.staff_id
    where p_from is null or t.created_at::date >= p_from
    group by s.id, s.prefix, s.first_name, s.last_name
    order by 4 desc, 3 desc, 3;
end $$;

-- ---------------------------------------------------------------------
-- สิทธิ์ (RLS)
-- ---------------------------------------------------------------------
alter table public.work_groups enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignees enable row level security;
alter table public.task_updates enable row level security;
alter table public.calendar_events enable row level security;
alter table public.work_logs enable row level security;

drop policy if exists work_groups_read on public.work_groups;
create policy work_groups_read on public.work_groups for select to authenticated using (true);
drop policy if exists work_groups_write on public.work_groups;
create policy work_groups_write on public.work_groups for update to authenticated using (public.is_director() or public.has_any_role(array['admin'])) with check (true);

-- ครูเห็นเฉพาะงานที่ตนรับผิดชอบ (รวมงานที่รับผิดชอบร่วม) · ผอ. เห็นทั้งหมด
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated using (public.is_director() or public.is_task_member(id));
drop policy if exists task_assignees_read on public.task_assignees;
create policy task_assignees_read on public.task_assignees for select to authenticated using (public.is_director() or public.is_task_member(task_id));
drop policy if exists task_updates_read on public.task_updates;
create policy task_updates_read on public.task_updates for select to authenticated using (public.is_director() or public.is_task_member(task_id));

-- ปฏิทิน: ทุกคนเห็น · ผอ. และธุรการบันทึก
drop policy if exists calendar_read on public.calendar_events;
create policy calendar_read on public.calendar_events for select to authenticated using (public.my_staff_id() is not null);
drop policy if exists calendar_write on public.calendar_events;
create policy calendar_write on public.calendar_events for all to authenticated
  using (public.saraban_role() in ('director', 'clerk')) with check (public.saraban_role() in ('director', 'clerk'));

-- บันทึกการปฏิบัติงาน: ครูจัดการของตนเอง · ผอ. อ่านได้ทั้งหมด
drop policy if exists work_logs_read on public.work_logs;
create policy work_logs_read on public.work_logs for select to authenticated using (staff_id = public.my_staff_id() or public.is_director());
drop policy if exists work_logs_write on public.work_logs;
create policy work_logs_write on public.work_logs for all to authenticated
  using (staff_id = public.my_staff_id()) with check (staff_id = public.my_staff_id());

do $$
declare t text;
begin
  foreach t in array array['calendar_events', 'work_logs'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()', t || '_audit', t);
  end loop;
  foreach t in array array['tasks', 'work_logs'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- ไฟล์หลักฐาน (รูป/PDF) ของรายงานงานและบันทึกการปฏิบัติงาน — path: <staff_id>/<ชื่อไฟล์>
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('work-files', 'work-files', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
    on conflict (id) do nothing;
    execute 'drop policy if exists work_files_read on storage.objects';
    execute $p$create policy work_files_read on storage.objects for select to authenticated
      using (bucket_id = 'work-files' and ((storage.foldername(name))[1] = public.my_staff_id()::text or public.is_director()
        or exists (select 1 from public.task_updates u where name = any(u.files) and public.is_task_member(u.task_id))))$p$;
    execute 'drop policy if exists work_files_write on storage.objects';
    execute $p$create policy work_files_write on storage.objects for insert to authenticated
      with check (bucket_id = 'work-files' and (storage.foldername(name))[1] = public.my_staff_id()::text)$p$;
    execute 'drop policy if exists work_files_delete on storage.objects';
    execute $p$create policy work_files_delete on storage.objects for delete to authenticated
      using (bucket_id = 'work-files' and (storage.foldername(name))[1] = public.my_staff_id()::text)$p$;
  end if;
end $$;

grant select on public.work_groups, public.tasks, public.task_assignees, public.task_updates to authenticated, service_role;
grant update on public.work_groups to authenticated;
grant select, insert, update, delete on public.calendar_events, public.work_logs to authenticated, service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
