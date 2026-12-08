-- =====================================================================
-- ช่วง ก : แผนที่ปักหมุดบ้านนักเรียน (เมนูดูแลช่วยเหลือ)
-- docs/superpowers/specs/2026-12-08-home-map-design.md
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

-- ตำแหน่งบ้านปัจจุบัน (1 แถวต่อนักเรียน) — แยกจาก students เพราะเป็นข้อมูลอ่อนไหว
create table if not exists public.student_homes (
  student_id uuid primary key references public.students(id) on delete cascade,
  latitude numeric(9,6) not null check (latitude between 5.5 and 20.5),
  longitude numeric(9,6) not null check (longitude between 97.3 and 105.7),
  accuracy_m numeric(7,1) check (accuracy_m >= 0),
  source text not null check (source in ('gps','map','manual','visit')),
  note text check (char_length(note) <= 200),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.staff(id)
);

-- ประวัติการเปลี่ยนพิกัด (ไม่ลบ ไม่แก้)
create table if not exists public.student_home_history (
  id bigserial primary key,
  student_id uuid not null references public.students(id) on delete cascade,
  latitude numeric(9,6),
  longitude numeric(9,6),
  accuracy_m numeric(7,1),
  source text,
  action text not null check (action in ('set','move','remove')),
  at timestamptz not null default now(),
  by uuid references public.staff(id)
);
create index if not exists student_home_history_student_idx on public.student_home_history (student_id, at desc);

-- ตำแหน่งโรงเรียน
alter table public.school_settings add column if not exists school_lat numeric(9,6) check (school_lat between 5.5 and 20.5);
alter table public.school_settings add column if not exists school_lng numeric(9,6) check (school_lng between 97.3 and 105.7);
alter table public.school_settings add column if not exists school_loc_accuracy_m numeric(7,1);
alter table public.school_settings add column if not exists school_loc_source text check (school_loc_source in ('gps','map','manual'));
alter table public.school_settings add column if not exists school_loc_updated_at timestamptz;

-- ความแม่นยำของตำแหน่งที่บันทึกขณะเยี่ยมบ้าน
alter table public.home_visits add column if not exists accuracy_m numeric(7,1) check (accuracy_m >= 0);

-- สิทธิ์อ่าน: กฎเดียวกับข้อมูลดูแลช่วยเหลือ (can_view_sensitive) · เขียนผ่านฟังก์ชันเท่านั้น
alter table public.student_homes enable row level security;
alter table public.student_home_history enable row level security;
drop policy if exists student_homes_read on public.student_homes;
create policy student_homes_read on public.student_homes for select to authenticated using (
  (select public.has_any_role(array['admin','executive','guidance']))
  or public.current_classroom_of(student_id) = any ((select public.my_homeroom_classrooms(false))::integer[]));
drop policy if exists student_home_history_read on public.student_home_history;
create policy student_home_history_read on public.student_home_history for select to authenticated using (
  (select public.has_any_role(array['admin','executive','guidance']))
  or public.current_classroom_of(student_id) = any ((select public.my_homeroom_classrooms(false))::integer[]));
revoke all on public.student_homes, public.student_home_history from anon;
revoke insert, update, delete, truncate on public.student_homes, public.student_home_history from authenticated;
grant select on public.student_homes, public.student_home_history to authenticated;
grant all on public.student_homes, public.student_home_history to service_role;

-- ตรวจพิกัด (ข้อความภาษาไทย)
create or replace function public.geo_check(p_lat numeric, p_lng numeric) returns void
language plpgsql immutable as $$
begin
  if p_lat is null or p_lng is null then
    raise exception 'กรุณาระบุพิกัดให้ครบทั้งละติจูดและลองจิจูด' using errcode = '22023';
  end if;
  if p_lat not between 5.5 and 20.5 or p_lng not between 97.3 and 105.7 then
    raise exception 'พิกัดอยู่นอกประเทศไทย ตรวจสอบว่าใส่ละติจูดและลองจิจูดถูกช่องหรือไม่' using errcode = '22023';
  end if;
end $$;

-- ปักหมุด/ย้ายหมุดบ้าน
create or replace function public.home_set(p_student uuid, p_lat numeric, p_lng numeric,
  p_accuracy numeric default null, p_source text default 'map', p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_class integer := current_classroom_of(p_student); v_action text; v_note text := nullif(trim(p_note), '');
begin
  if v_class is null then
    raise exception 'ไม่พบห้องเรียนปีปัจจุบันของนักเรียนคนนี้' using errcode = '22023';
  end if;
  if not can_edit_care(v_class) then
    raise exception 'ไม่มีสิทธิ์ปักหมุดบ้านนักเรียนห้องนี้' using errcode = '42501';
  end if;
  perform geo_check(p_lat, p_lng);
  if p_source is null or p_source not in ('gps','map','manual','visit') then
    raise exception 'วิธีได้พิกัดไม่ถูกต้อง' using errcode = '22023';
  end if;
  if p_accuracy is not null and (p_accuracy < 0 or p_accuracy > 100000) then
    raise exception 'ค่าความแม่นยำไม่ถูกต้อง' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception 'หมายเหตุยาวเกิน 200 ตัวอักษร' using errcode = '22023';
  end if;
  v_action := case when exists (select 1 from student_homes where student_id = p_student) then 'move' else 'set' end;
  insert into student_homes (student_id, latitude, longitude, accuracy_m, source, note, updated_at, updated_by)
  values (p_student, round(p_lat, 6), round(p_lng, 6), round(p_accuracy, 1), p_source, v_note, now(), my_staff_id())
  on conflict (student_id) do update set latitude = excluded.latitude, longitude = excluded.longitude,
    accuracy_m = excluded.accuracy_m, source = excluded.source, note = excluded.note,
    updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  insert into student_home_history (student_id, latitude, longitude, accuracy_m, source, action, by)
  values (p_student, round(p_lat, 6), round(p_lng, 6), round(p_accuracy, 1), p_source, v_action, my_staff_id());
  -- ไม่เก็บพิกัดใน audit_log
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'student_homes', p_student::text, v_action,
    case v_action when 'set' then 'ปักหมุดบ้าน' else 'ย้ายหมุดบ้าน' end);
  return jsonb_build_object('action', v_action);
end $$;

-- ลบหมุดบ้าน (ไม่ลบนักเรียน ไม่ลบประวัติ)
create or replace function public.home_remove(p_student uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_class integer := current_classroom_of(p_student);
begin
  if v_class is null or not can_edit_care(v_class) then
    raise exception 'ไม่มีสิทธิ์ลบหมุดบ้านนักเรียนคนนี้' using errcode = '42501';
  end if;
  delete from student_homes where student_id = p_student;
  if not found then return false; end if;
  insert into student_home_history (student_id, action, by) values (p_student, 'remove', my_staff_id());
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'student_homes', p_student::text, 'remove', 'ลบหมุดบ้าน');
  return true;
end $$;

-- รายการบนแผนที่ (ห้องที่ไม่มีสิทธิ์ถูกข้าม)
-- สถานะ: follow = ต้องติดตาม · visited = เยี่ยมแล้ว · pending = รอเยี่ยม
create or replace function public.home_map(p_classrooms integer[])
returns table (student_id uuid, classroom_id integer, grade text, room smallint, number smallint,
  student_code text, prefix text, first_name text, last_name text,
  latitude numeric, longitude numeric, accuracy_m numeric, source text, note text, updated_at timestamptz,
  status text, last_visit date, can_edit boolean)
language sql stable security definer set search_path = public as $$
  with rooms as (
    select c.id, c.year, c.grade, c.room, can_edit_care(c.id) as can_edit
    from classrooms c where c.id = any (p_classrooms) and can_view_sensitive(c.id)
  )
  select s.id, r.id, r.grade, r.room, e.number, s.student_code, s.prefix, s.first_name, s.last_name,
    h.latitude, h.longitude, h.accuracy_m, h.source, h.note, h.updated_at,
    case
      when coalesce(lv.safety_risk, false) or exists (select 1 from interventions i
        where i.student_id = s.id and i.year = r.year and i.status = 'ongoing') then 'follow'
      when lv.visit_date is not null then 'visited'
      else 'pending' end,
    lv.visit_date, r.can_edit
  from rooms r
  join enrollments e on e.classroom_id = r.id
  join students s on s.id = e.student_id and s.status = 'studying'
  left join student_homes h on h.student_id = s.id
  left join lateral (select v.visit_date, v.safety_risk from home_visits v
    where v.student_id = s.id and v.year = r.year order by v.visit_date desc, v.created_at desc limit 1) lv on true
  order by r.grade, r.room, e.number nulls last, s.first_name
$$;

-- สรุปต่อห้อง (นับ "ต้องติดตาม" ที่มีบันทึกเยี่ยมเป็นเยี่ยมแล้วด้วย)
create or replace function public.home_summary(p_classrooms integer[])
returns table (classroom_id integer, students integer, pinned integer, unpinned integer,
  visited integer, pending integer, follow integer, visited_percent numeric)
language sql stable security definer set search_path = public as $$
  select m.classroom_id, count(*)::int,
    count(*) filter (where m.latitude is not null)::int,
    count(*) filter (where m.latitude is null)::int,
    count(*) filter (where m.last_visit is not null)::int,
    count(*) filter (where m.status = 'pending')::int,
    count(*) filter (where m.status = 'follow')::int,
    round(100.0 * count(*) filter (where m.last_visit is not null) / nullif(count(*), 0), 1)
  from home_map(p_classrooms) m
  group by m.classroom_id
$$;

-- ตำแหน่งโรงเรียน (ผู้ดูแลระบบเท่านั้น)
create or replace function public.school_location_set(p_lat numeric, p_lng numeric,
  p_accuracy numeric default null, p_source text default 'map')
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then
    raise exception 'ตั้งตำแหน่งโรงเรียนได้เฉพาะผู้ดูแลระบบ' using errcode = '42501';
  end if;
  perform geo_check(p_lat, p_lng);
  if p_source is null or p_source not in ('gps','map','manual') then
    raise exception 'วิธีได้พิกัดไม่ถูกต้อง' using errcode = '22023';
  end if;
  update school_settings set school_lat = round(p_lat, 6), school_lng = round(p_lng, 6),
    school_loc_accuracy_m = round(p_accuracy, 1), school_loc_source = p_source, school_loc_updated_at = now()
  where id = 1;
end $$;

revoke execute on function public.geo_check(numeric, numeric) from public, anon;
revoke execute on function public.home_set(uuid, numeric, numeric, numeric, text, text) from public, anon;
revoke execute on function public.home_remove(uuid) from public, anon;
revoke execute on function public.home_map(integer[]) from public, anon;
revoke execute on function public.home_summary(integer[]) from public, anon;
revoke execute on function public.school_location_set(numeric, numeric, numeric, text) from public, anon;
grant execute on function public.geo_check(numeric, numeric), public.home_set(uuid, numeric, numeric, numeric, text, text),
  public.home_remove(uuid), public.home_map(integer[]), public.home_summary(integer[]),
  public.school_location_set(numeric, numeric, numeric, text) to authenticated, service_role;
