-- =====================================================================
-- ตารางงาน / นัดหมายราชการ: ขยายปฏิทินโรงเรียน (calendar_events)
-- หมวดใหม่ ไปราชการ/อบรม · ผู้รับผิดชอบ · ด่วน · การมองเห็น · อ้างอิงหนังสือสารบรรณ · ไฟล์แนบ
-- แจ้งเตือนล่วงหน้า (Web Push เท่านั้น) · เช็กชื่อเข้าประชุมด้วย QR ที่เปลี่ยนทุก 30 วินาที (+ รัศมีโรงเรียน)
-- ลิงก์ปฏิทินส่วนตัว (ICS) · ไฟล์นี้รันซ้ำได้
-- ผู้ลงนัด: ผอ. ธุรการ หัวหน้ากลุ่มงาน (saraban_role director/clerk/head) และผู้ดูแลระบบ
-- แก้/ลบ: ผอ. ธุรการ ผู้ดูแลระบบ ทุกรายการ · หัวหน้ากลุ่มงาน เฉพาะที่ตนสร้าง
-- =====================================================================

alter table public.calendar_events drop constraint if exists calendar_events_kind_check;
alter table public.calendar_events add constraint calendar_events_kind_check
  check (kind in ('activity', 'meeting', 'duty', 'deadline', 'holiday', 'official', 'training'));
alter table public.calendar_events
  add column if not exists owner_id uuid references public.staff(id) on delete set null,
  add column if not exists urgent boolean not null default false,
  add column if not exists visibility text not null default 'all',
  add column if not exists book_id uuid references public.saraban_books(id) on delete set null,
  add column if not exists files text[] not null default '{}',
  add column if not exists remind_minutes integer,
  add column if not exists reminded_at timestamptz,
  add column if not exists checkin boolean not null default false,
  add column if not exists checkin_geofence boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();
alter table public.calendar_events drop constraint if exists calendar_events_visibility_check;
alter table public.calendar_events add constraint calendar_events_visibility_check check (visibility in ('all', 'related'));
alter table public.calendar_events drop constraint if exists calendar_events_remind_check;
alter table public.calendar_events add constraint calendar_events_remind_check check (remind_minutes is null or remind_minutes in (30, 60, 1440));
alter table public.calendar_events drop constraint if exists calendar_events_files_check;
alter table public.calendar_events add constraint calendar_events_files_check check (cardinality(files) <= 5);
create index if not exists calendar_events_remind_idx on public.calendar_events (starts_on) where remind_minutes is not null and reminded_at is null;

drop trigger if exists calendar_events_touch on public.calendar_events;
create trigger calendar_events_touch before update on public.calendar_events for each row execute function public.touch_updated_at();

-- แก้เวลา/วันที่ → แจ้งเตือนล่วงหน้าใหม่
create or replace function public.calendar_events_reset_remind() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.starts_on, new.start_time, new.remind_minutes) is distinct from (old.starts_on, old.start_time, old.remind_minutes) then
    new.reminded_at := null;
  end if;
  return new;
end $$;
drop trigger if exists calendar_events_reset_remind on public.calendar_events;
create trigger calendar_events_reset_remind before update on public.calendar_events for each row execute function public.calendar_events_reset_remind();

-- ผู้สร้าง = ผู้ใช้ที่บันทึก (ปลอมไม่ได้) · ไม่ระบุผู้รับผิดชอบ = ผู้สร้าง
create or replace function public.calendar_events_set_creator() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if my_staff_id() is not null then new.created_by := my_staff_id(); end if;
  new.owner_id := coalesce(new.owner_id, new.created_by);
  return new;
end $$;
drop trigger if exists calendar_events_set_creator on public.calendar_events;
create trigger calendar_events_set_creator before insert on public.calendar_events for each row execute function public.calendar_events_set_creator();

-- ---------------------------------------------------------------------
-- สิทธิ์
-- ---------------------------------------------------------------------
create or replace function public.can_create_event() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(saraban_role() in ('director', 'clerk', 'head'), false) or has_any_role(array['admin'])
$$;

create or replace function public.can_manage_all_events() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(saraban_role() in ('director', 'clerk'), false) or has_any_role(array['admin'])
$$;

-- ผู้จัด: แก้ไข/เปิด QR/ดูรายชื่อเช็กชื่อได้
create or replace function public.can_edit_event(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select can_manage_all_events() or exists (select 1 from calendar_events e where e.id = p_event
    and my_staff_id() is not null and (e.created_by = my_staff_id() or e.owner_id = my_staff_id()))
$$;

-- เห็นรายการ: ทุกคน (visibility = all) หรือผู้เกี่ยวข้อง/ผู้จัด/ผู้บริหาร
create or replace function public.can_see_event(p_visibility text, p_staff uuid[], p_owner uuid, p_creator uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select my_staff_id() is not null and (p_visibility = 'all' or my_staff_id() = any (p_staff) or my_staff_id() in (p_owner, p_creator)
    or can_manage_all_events() or has_any_role(array['executive']))
$$;

drop policy if exists calendar_read on public.calendar_events;
create policy calendar_read on public.calendar_events for select to authenticated
  using ((select public.can_see_event(visibility, staff_ids, owner_id, created_by)));
drop policy if exists calendar_write on public.calendar_events;
drop policy if exists calendar_insert on public.calendar_events;
create policy calendar_insert on public.calendar_events for insert to authenticated
  with check ((select public.can_create_event()));
drop policy if exists calendar_update on public.calendar_events;
-- แก้ไข: ผอ./ธุรการ/ผู้ดูแล ทุกรายการ · ผู้สร้าง (ที่ยังมีสิทธิ์ลงนัด) · ผู้รับผิดชอบ (ผู้จัด แนบไฟล์/แก้รายละเอียดได้)
create policy calendar_update on public.calendar_events for update to authenticated
  using ((select public.can_manage_all_events()) or (created_by = (select public.my_staff_id()) and (select public.can_create_event()))
    or owner_id = (select public.my_staff_id()))
  with check ((select public.can_manage_all_events()) or (created_by = (select public.my_staff_id()) and (select public.can_create_event()))
    or owner_id = (select public.my_staff_id()));
drop policy if exists calendar_delete on public.calendar_events;
create policy calendar_delete on public.calendar_events for delete to authenticated
  using ((select public.can_manage_all_events()) or (created_by = (select public.my_staff_id()) and (select public.can_create_event())));

-- ---------------------------------------------------------------------
-- เช็กชื่อเข้าประชุม
-- ---------------------------------------------------------------------
-- รหัสลับของ QR แยกตาราง (ไม่มีใครอ่านตรงได้ — ใช้ผ่าน event_qr / event_checkin เท่านั้น)
create table if not exists public.event_checkin_keys (
  event_id uuid primary key references public.calendar_events(id) on delete cascade,
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
alter table public.event_checkin_keys enable row level security;
revoke all on public.event_checkin_keys from public, anon, authenticated;

create table if not exists public.event_checkins (
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  staff_id uuid not null references public.staff(id) on delete cascade,
  status text not null default 'present' check (status in ('present', 'leave', 'official')),
  method text not null default 'qr' check (method in ('qr', 'manual')),
  checked_at timestamptz not null default now(),
  distance_m integer,              -- ระยะจากโรงเรียน (เฉพาะรายการที่ตรวจรัศมี) ไม่เก็บพิกัด
  marked_by uuid references public.staff(id) on delete set null,
  primary key (event_id, staff_id)
);
create index if not exists event_checkins_staff_idx on public.event_checkins (staff_id, checked_at);
alter table public.event_checkins enable row level security;
drop policy if exists event_checkins_read on public.event_checkins;
create policy event_checkins_read on public.event_checkins for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.can_edit_event(event_id)) or (select public.has_any_role(array['executive'])));
revoke insert, update, delete on public.event_checkins from authenticated, anon;
grant select on public.event_checkins to authenticated, service_role;

-- ช่วงเวลา QR 30 วินาที
create or replace function public.event_qr_window(p_at timestamptz default now()) returns bigint
language sql immutable as $$ select floor(extract(epoch from p_at) / 30)::bigint $$;

create or replace function public.event_qr_code(p_secret text, p_window bigint) returns text
language sql immutable as $$ select substr(md5(p_secret || ':' || p_window), 1, 12) $$;

-- ผู้จัดขอรหัส QR ปัจจุบัน (หน้าจอเรียกซ้ำทุก ~25 วินาที)
create or replace function public.event_qr(p_event uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e calendar_events; k text; w bigint := event_qr_window();
begin
  select * into e from calendar_events where id = p_event;
  if not found then raise exception 'ไม่พบรายการ' using errcode = 'P0002'; end if;
  if not can_edit_event(p_event) then raise exception 'เฉพาะผู้จัดหรือผู้ดูแลตารางงาน' using errcode = '42501'; end if;
  if not e.checkin then raise exception 'รายการนี้ไม่ได้เปิดเช็กชื่อ' using errcode = '22023'; end if;
  insert into event_checkin_keys (event_id) values (p_event) on conflict (event_id) do nothing;
  select secret into k from event_checkin_keys where event_id = p_event;
  return jsonb_build_object('code', event_qr_code(k, w),
    'expires_at', to_timestamp((w + 1) * 30), 'geofence', e.checkin_geofence);
end $$;

-- ระยะทางเส้นตรง (เมตร)
create or replace function public.geo_distance_m(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric) returns integer
language sql immutable as $$
  select round(2 * 6371000 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))::int
$$;

-- รัศมีเช็กชื่อจากโรงเรียน (เมตร) — บวกความคลาดเคลื่อนของ GPS ไม่เกิน 100 ม.
create or replace function public.event_checkin_radius() returns integer language sql immutable as $$ select 300 $$;

-- ครูสแกน QR: ต้องเป็นวันของรายการ · รหัสช่วงปัจจุบันหรือก่อนหน้า (60 วินาที) · ถ้าตรวจรัศมีต้องอยู่ใกล้โรงเรียน
create or replace function public.event_checkin(p_event uuid, p_code text, p_lat numeric default null, p_lng numeric default null, p_accuracy numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e calendar_events; k text; w bigint := event_qr_window(); me uuid := my_staff_id(); d integer;
  s school_settings; today date := (now() at time zone 'Asia/Bangkok')::date; prev event_checkins;
begin
  if me is null then raise exception 'ต้องเข้าสู่ระบบด้วยบัญชีครู' using errcode = '42501'; end if;
  select * into e from calendar_events where id = p_event;
  if not found or not e.checkin then raise exception 'ไม่พบรายการที่เปิดเช็กชื่อ' using errcode = 'P0002'; end if;
  if today < e.starts_on or today > e.ends_on then raise exception 'เช็กชื่อได้เฉพาะวันที่จัด' using errcode = '22023'; end if;
  select secret into k from event_checkin_keys where event_id = p_event;
  if k is null or coalesce(p_code, '') not in (event_qr_code(k, w), event_qr_code(k, w - 1)) then
    raise exception 'QR หมดอายุ กรุณาสแกนจากหน้าจอใหม่อีกครั้ง' using errcode = '22023';
  end if;
  if e.checkin_geofence then
    select * into s from school_settings limit 1;
    if s.school_lat is null then raise exception 'ยังไม่ได้ตั้งตำแหน่งโรงเรียน' using errcode = '22023'; end if;
    if p_lat is null or p_lng is null then raise exception 'ต้องเปิดตำแหน่ง (GPS) เพื่อเช็กชื่อรายการนี้' using errcode = '22023'; end if;
    d := geo_distance_m(s.school_lat, s.school_lng, p_lat, p_lng);
    if d > event_checkin_radius() + least(coalesce(p_accuracy, 0), 100) then
      raise exception 'อยู่ห่างจากโรงเรียน % ม. — ต้องอยู่ในรัศมี % ม.', d, event_checkin_radius() using errcode = '22023';
    end if;
  end if;
  select * into prev from event_checkins where event_id = p_event and staff_id = me;
  if found and prev.status = 'present' then
    return jsonb_build_object('already', true, 'checked_at', prev.checked_at, 'title', e.title);
  end if;
  insert into event_checkins (event_id, staff_id, status, method, checked_at, distance_m)
  values (p_event, me, 'present', 'qr', now(), d)
  on conflict (event_id, staff_id) do update set status = 'present', method = 'qr', checked_at = now(), distance_m = d, marked_by = null;
  return jsonb_build_object('already', false, 'checked_at', now(), 'title', e.title);
end $$;

-- ผู้จัดทำเครื่องหมายแทน (มา/ลา/ไปราชการ) หรือลบ (p_status = null)
create or replace function public.event_mark(p_event uuid, p_staff uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_edit_event(p_event) then raise exception 'เฉพาะผู้จัดหรือผู้ดูแลตารางงาน' using errcode = '42501'; end if;
  if p_status is null then
    delete from event_checkins where event_id = p_event and staff_id = p_staff;
  elsif p_status in ('present', 'leave', 'official') then
    insert into event_checkins (event_id, staff_id, status, method, checked_at, marked_by)
    values (p_event, p_staff, p_status, 'manual', now(), my_staff_id())
    on conflict (event_id, staff_id) do update set status = excluded.status, method = 'manual', marked_by = excluded.marked_by;
  else
    raise exception 'สถานะไม่ถูกต้อง' using errcode = '22023';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- ผู้รับแจ้งเตือนของรายการ: ผู้เกี่ยวข้อง + ผู้รับผิดชอบ · ไม่ระบุใคร = ครูทุกคนที่ยังทำงาน
-- ---------------------------------------------------------------------
create or replace function public.event_audience(p_event uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select s.id from calendar_events e join staff s on s.active
  where e.id = p_event and (cardinality(e.staff_ids) = 0 or s.id = any (e.staff_ids) or s.id = e.owner_id)
$$;

-- งานตั้งเวลา (service_role): รายการที่ถึงเวลาเตือนล่วงหน้า แล้วทำเครื่องหมายว่าเตือนแล้ว
create or replace function public.event_due_reminders() returns table (event_id uuid, title text, kind text, starts_on date,
  start_time time, place text, urgent boolean, staff_ids uuid[])
language plpgsql security definer set search_path = public as $$
declare nowtz timestamp := now() at time zone 'Asia/Bangkok';
begin
  return query
  with due as (
    update calendar_events e set reminded_at = now()
    where e.remind_minutes is not null and e.reminded_at is null and e.starts_on between nowtz::date and nowtz::date + 2
      and (e.starts_on + coalesce(e.start_time, time '08:00')) - make_interval(mins => e.remind_minutes) <= nowtz
      and (e.starts_on + coalesce(e.start_time, time '08:00')) > nowtz
    returning e.*
  )
  select d.id, d.title, d.kind, d.starts_on, d.start_time, d.place, d.urgent,
    array(select event_audience(d.id)) from due d;
end $$;

-- สรุปประจำวัน: รายการวันนี้ของแต่ละคน (เฉพาะคนที่มีรายการ)
create or replace function public.event_daily_digest(p_date date default (now() at time zone 'Asia/Bangkok')::date)
returns table (staff_id uuid, items jsonb)
language sql stable security definer set search_path = public as $$
  select a.sid, jsonb_agg(jsonb_build_object('title', e.title, 'kind', e.kind, 'start_time', e.start_time, 'place', e.place, 'urgent', e.urgent)
    order by e.start_time nulls first, e.title)
  from calendar_events e cross join lateral event_audience(e.id) a(sid)
  where p_date between e.starts_on and e.ends_on and e.kind <> 'holiday'
  group by a.sid
$$;

-- กันงานตั้งเวลาทำซ้ำ (เช่น สรุปเช้าวันละครั้ง)
create table if not exists public.scheduler_runs (
  job text not null,
  run_key text not null,
  ran_at timestamptz not null default now(),
  primary key (job, run_key)
);
alter table public.scheduler_runs enable row level security;
revoke all on public.scheduler_runs from public, anon, authenticated;

create or replace function public.scheduler_claim(p_job text, p_key text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into scheduler_runs (job, run_key) values (p_job, p_key);
  return true;
exception when unique_violation then
  return false;
end $$;

-- ---------------------------------------------------------------------
-- ปฏิทินส่วนตัว (ICS): ลิงก์ลับต่อคน
-- ---------------------------------------------------------------------
create table if not exists public.staff_ics_tokens (
  staff_id uuid primary key references public.staff(id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now()
);
alter table public.staff_ics_tokens enable row level security;
revoke all on public.staff_ics_tokens from public, anon, authenticated;

-- สร้าง/เปลี่ยนลิงก์ (ลิงก์เดิมใช้ไม่ได้ทันที) · p_rotate = false คืนลิงก์เดิมถ้ามี
create or replace function public.ics_token(p_rotate boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := my_staff_id(); t text;
begin
  if me is null then raise exception 'ต้องเข้าสู่ระบบด้วยบัญชีครู' using errcode = '42501'; end if;
  if not p_rotate then select token into t from staff_ics_tokens where staff_id = me; end if;
  if t is null then
    t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    insert into staff_ics_tokens (staff_id, token) values (me, t)
    on conflict (staff_id) do update set token = excluded.token, created_at = now();
  end if;
  return t;
end $$;

-- ยกเลิกลิงก์
create or replace function public.ics_token_revoke() returns void
language sql security definer set search_path = public as $$
  delete from staff_ics_tokens where staff_id = my_staff_id()
$$;

-- service_role: รายการของเจ้าของลิงก์ (ย้อนหลัง 60 วัน ล่วงหน้า 1 ปี)
create or replace function public.ics_events(p_token text) returns table (id uuid, title text, detail text, kind text,
  starts_on date, ends_on date, start_time time, end_time time, place text, urgent boolean, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.detail, e.kind, e.starts_on, e.ends_on, e.start_time, e.end_time, e.place, e.urgent, e.updated_at
  from staff_ics_tokens t join staff s on s.id = t.staff_id and s.active
  join calendar_events e on e.ends_on >= current_date - 60 and e.starts_on <= current_date + 365
    and (e.visibility = 'all' or t.staff_id = any (e.staff_ids) or t.staff_id in (e.owner_id, e.created_by))
  where t.token = p_token and length(p_token) >= 32
$$;

-- ---------------------------------------------------------------------
-- รายงานสรุปตารางปฏิบัติราชการ (ช่วงวันที่ · หมวด · บุคคล)
-- ---------------------------------------------------------------------
create or replace function public.event_report(p_from date, p_to date, p_kind text default null, p_staff uuid default null)
returns table (id uuid, title text, kind text, starts_on date, ends_on date, start_time time, end_time time, place text,
  owner_name text, urgent boolean, book_no text, invited integer, present integer, leave integer, official integer)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.kind, e.starts_on, e.ends_on, e.start_time, e.end_time, e.place,
    nullif(trim(coalesce(o.prefix, '') || coalesce(o.first_name, '') || ' ' || coalesce(o.last_name, '')), ''),
    e.urgent,
    case when b.id is not null then b.receive_no || '/' || b.year end,
    (select count(*)::int from event_audience(e.id)),
    (select count(*)::int from event_checkins c where c.event_id = e.id and c.status = 'present'),
    (select count(*)::int from event_checkins c where c.event_id = e.id and c.status = 'leave'),
    (select count(*)::int from event_checkins c where c.event_id = e.id and c.status = 'official')
  from calendar_events e
  left join staff o on o.id = e.owner_id
  left join saraban_books b on b.id = e.book_id
  where e.kind <> 'holiday' and e.starts_on <= p_to and e.ends_on >= p_from
    and (p_kind is null or e.kind = p_kind)
    and (p_staff is null or p_staff = any (e.staff_ids) or p_staff in (e.owner_id, e.created_by))
    and can_see_event(e.visibility, e.staff_ids, e.owner_id, e.created_by)
  order by e.starts_on, e.start_time nulls first, e.title
$$;

-- ---------------------------------------------------------------------
-- ไฟล์แนบ: bucket event-files · path <event_id>/<ชื่อไฟล์> · อ่านได้เมื่อเห็นรายการ
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('event-files', 'event-files', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
    on conflict (id) do nothing;
    execute 'drop policy if exists event_files_read on storage.objects';
    execute $p$create policy event_files_read on storage.objects for select to authenticated
      using (bucket_id = 'event-files' and exists (select 1 from public.calendar_events e
        where e.id::text = (storage.foldername(name))[1] and public.can_see_event(e.visibility, e.staff_ids, e.owner_id, e.created_by)))$p$;
    execute 'drop policy if exists event_files_write on storage.objects';
    execute $p$create policy event_files_write on storage.objects for insert to authenticated
      with check (bucket_id = 'event-files' and exists (select 1 from public.calendar_events e
        where e.id::text = (storage.foldername(name))[1] and public.can_edit_event(e.id)))$p$;
    execute 'drop policy if exists event_files_delete on storage.objects';
    execute $p$create policy event_files_delete on storage.objects for delete to authenticated
      using (bucket_id = 'event-files' and exists (select 1 from public.calendar_events e
        where e.id::text = (storage.foldername(name))[1] and public.can_edit_event(e.id)))$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- สิทธิ์เรียกฟังก์ชัน
-- ---------------------------------------------------------------------
revoke all on function public.event_qr(uuid), public.event_checkin(uuid, text, numeric, numeric, numeric),
  public.event_mark(uuid, uuid, text), public.ics_token(boolean), public.ics_token_revoke(),
  public.event_report(date, date, text, uuid), public.can_create_event(), public.can_manage_all_events(),
  public.can_edit_event(uuid), public.can_see_event(text, uuid[], uuid, uuid) from public, anon;
grant execute on function public.event_qr(uuid), public.event_checkin(uuid, text, numeric, numeric, numeric),
  public.event_mark(uuid, uuid, text), public.ics_token(boolean), public.ics_token_revoke(),
  public.event_report(date, date, text, uuid), public.can_create_event(), public.can_manage_all_events(),
  public.can_edit_event(uuid), public.can_see_event(text, uuid[], uuid, uuid) to authenticated, service_role;
-- งานตั้งเวลา/ICS: เฉพาะเซิร์ฟเวอร์
revoke all on function public.event_due_reminders(), public.event_daily_digest(date), public.scheduler_claim(text, text),
  public.ics_events(text), public.event_audience(uuid) from public, anon, authenticated;
grant execute on function public.event_due_reminders(), public.event_daily_digest(date), public.scheduler_claim(text, text),
  public.ics_events(text), public.event_audience(uuid) to service_role;
-- ฟังก์ชันทริกเกอร์ไม่ต้องเรียกผ่าน API · ฟังก์ชันคำนวณล็อก search_path
revoke all on function public.calendar_events_set_creator(), public.calendar_events_reset_remind() from public, anon, authenticated;
alter function public.event_qr_window(timestamptz) set search_path = public;
alter function public.event_qr_code(text, bigint) set search_path = public;
alter function public.geo_distance_m(numeric, numeric, numeric, numeric) set search_path = public;
alter function public.event_checkin_radius() set search_path = public;
