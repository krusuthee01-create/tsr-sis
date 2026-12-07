-- =====================================================================
-- ระยะที่ 4: นิเทศภายใน (ย้ายจากระบบ GAS "ระบบการนิเทศภายใน")
-- ครูจอง → ผู้ประสานงาน (ผอ./วิชาการ) อนุมัติ + มอบหมายผู้นิเทศ → ครูส่งแผน/สื่อ/คลิป → ผู้นิเทศตรวจเอกสาร
-- → วันนิเทศ: ครูอัปโหลดภาพ 1–4 ภาพ → ผู้นิเทศประเมิน (ร่าง → ประกาศผล) → ครูรับทราบผล
-- ผลประเมินเก็บชุดคำถามที่ใช้จริงไว้ทุกครั้ง (แก้แบบประเมินภายหลังไม่กระทบผลเก่า)
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

-- แบบประเมิน (หลายรุ่น เปิดใช้ทีละ 1 รุ่น) — items = [{topic, subs: [ข้อย่อย…]}]
create table if not exists public.supervision_forms (
  id serial primary key,
  name text not null unique check (length(trim(name)) between 1 and 200),
  items jsonb not null default '[]',
  excellent numeric(5,2) not null default 90,   -- ร้อยละขั้นต่ำของระดับ ดีเยี่ยม / ดีมาก / ดี (ต่ำกว่า = พอใช้)
  very_good numeric(5,2) not null default 80,
  good numeric(5,2) not null default 70,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (excellent > very_good and very_good > good and good > 0 and excellent <= 100)
);
create unique index if not exists supervision_forms_one_active on public.supervision_forms (active) where active;

-- ผู้นิเทศตามคำสั่งแต่งตั้งรายปีการศึกษา
create table if not exists public.supervision_supervisors (
  year integer not null check (year between 2500 and 2700),
  staff_id uuid not null references public.staff(id) on delete cascade,
  duty text,                       -- หน้าที่ในคณะกรรมการ เช่น ประธาน, กรรมการ
  sort smallint not null default 0,
  primary key (year, staff_id)
);

create table if not exists public.supervision_bookings (
  id uuid primary key default gen_random_uuid(),
  year integer not null check (year between 2500 and 2700),
  term smallint not null check (term in (1, 2)),
  staff_id uuid not null references public.staff(id),
  obs_date date not null,
  period smallint check (period between 0 and 12),       -- 0/ว่าง = นอกคาบ (ระบุเวลาเอง)
  start_time time not null,
  end_time time not null,
  classroom_id integer references public.classrooms(id) on delete set null,
  room_label text not null check (length(trim(room_label)) between 1 and 60),   -- ป.6/1
  subject_id integer references public.subjects(id) on delete set null,
  subject_label text not null check (length(trim(subject_label)) between 1 and 200),
  learning_area text,
  topic text,                                              -- หน่วย/เรื่องที่สอน
  status text not null default 'pending' check (status in ('pending', 'returned', 'confirmed', 'completed', 'cancelled')),
  supervisor_id uuid references public.staff(id),
  admin_note text,
  -- เอกสารประกอบการนิเทศ (ผู้นิเทศตรวจ)
  plan_work_id uuid references public.work_submissions(id) on delete set null,   -- แผนจากคลังแผนฯ
  video_url text,
  doc_note text,                                           -- หมายเหตุจากครู
  doc_status text check (doc_status in ('pending', 'passed', 'revision')),
  doc_review_note text,
  doc_reviewed_at timestamptz,
  legacy_id text unique,
  created_by uuid references public.staff(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists supervision_bookings_date_idx on public.supervision_bookings (obs_date, start_time);
create index if not exists supervision_bookings_staff_idx on public.supervision_bookings (staff_id, year, term);
create index if not exists supervision_bookings_sup_idx on public.supervision_bookings (supervisor_id, status);
create index if not exists supervision_bookings_term_idx on public.supervision_bookings (year, term, status);

-- ไฟล์: plan = แผนการสอน · media = สื่อ · other = เอกสารอื่น · photo = ภาพกิจกรรม (1–4)
create table if not exists public.supervision_files (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.supervision_bookings(id) on delete cascade,
  staff_id uuid not null references public.staff(id),     -- เจ้าของ (ครูผู้รับการนิเทศ)
  kind text not null check (kind in ('plan', 'media', 'other', 'photo')),
  drive_file_id text unique,
  external_url text,
  name text not null,
  size bigint,
  created_at timestamptz not null default now(),
  check (drive_file_id is not null or external_url is not null)
);
create index if not exists supervision_files_booking_idx on public.supervision_files (booking_id, kind, created_at);

create table if not exists public.supervision_evaluations (
  booking_id uuid primary key references public.supervision_bookings(id) on delete cascade,
  staff_id uuid not null references public.staff(id),     -- ครูผู้รับการนิเทศ (ใช้ใน RLS)
  supervisor_id uuid references public.staff(id),
  supervisor_name text,
  form_id integer references public.supervision_forms(id) on delete set null,
  questions jsonb not null default '[]',   -- [{id, topic, sub}] ชุดคำถามที่ใช้จริง
  scores jsonb not null default '{}',      -- {id: 1–5}
  sections jsonb not null default '[]',    -- [{topic, score, max, percent}]
  raw_score integer,
  max_score integer,
  percent numeric(5,2),
  rating text,
  strengths text,
  improvements text,
  suggestions text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  legacy_format boolean not null default false,   -- ผลรูปแบบเก่าจากระบบเดิม (ไม่นับในสถิติรายด้าน)
  published_at timestamptz,
  acknowledged_at timestamptz,
  teacher_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists supervision_evaluations_staff_idx on public.supervision_evaluations (staff_id, status);

create table if not exists public.supervision_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.supervision_bookings(id) on delete cascade,
  owner_id uuid not null references public.staff(id),
  actor_id uuid references public.staff(id),
  actor_name text,
  action text not null check (action in ('book', 'edit', 'approve', 'return', 'reassign', 'cancel', 'file', 'unfile',
    'docs', 'docs_pass', 'docs_revision', 'photo', 'publish', 'unpublish', 'acknowledge')),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists supervision_events_booking_idx on public.supervision_events (booking_id, created_at);

-- ---------------------------------------------------------------------
-- สิทธิ์
-- ---------------------------------------------------------------------
-- ผู้ประสานงานการนิเทศ (Admin ของระบบเดิม): ผอ. และฝ่ายวิชาการ
create or replace function public.sup_is_coordinator() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(is_director(), false) or has_any_role(array['academic'])
$$;

-- เห็นการนิเทศของทุกคน: ผู้ประสานงาน ผู้บริหาร ผู้ดูแลระบบ
create or replace function public.sup_can_view_all() returns boolean
language sql stable security definer set search_path = public as $$
  select sup_is_coordinator() or has_any_role(array['admin', 'executive'])
$$;

create or replace function public.sup_coordinator_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from staff where active and (saraban_role = 'director' or 'academic' = any(roles))
$$;

-- เห็นรายการนิเทศนี้: เจ้าของ ผู้นิเทศที่ได้รับมอบหมาย หรือผู้เห็นทั้งหมด
create or replace function public.sup_can_see(p_booking uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select sup_can_view_all() or exists (
    select 1 from supervision_bookings b where b.id = p_booking and my_staff_id() in (b.staff_id, b.supervisor_id))
$$;

create or replace function public.sup_staff_name(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select trim(coalesce(prefix, '') || first_name || ' ' || last_name) from staff where id = p
$$;

create or replace function public.sup_event(p_booking uuid, p_action text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into supervision_events (booking_id, owner_id, actor_id, actor_name, action, note)
  select b.id, b.staff_id, my_staff_id(), current_staff_name(), p_action, nullif(left(trim(coalesce(p_note, '')), 500), '')
  from supervision_bookings b where b.id = p_booking
$$;

-- ภาคเรียนของวันที่: ใช้ตาราง terms ถ้ามี ไม่มีก็คำนวณจากเดือน
create or replace function public.sup_term_of(d date, out year int, out term smallint)
language sql stable security definer set search_path = public as $$
  select coalesce(t.year, f.year), coalesce(t.term, f.term)
  from term_of_date(d) f left join lateral (
    select year, term from terms where d between start_date and end_date order by start_date desc limit 1) t on true
$$;

-- รายการที่ชนกัน (วันเดียวกัน เวลาซ้อนกัน และเป็นครูคนเดียวกัน ห้องเดียวกัน หรือผู้นิเทศคนเดียวกัน)
create or replace function public.sup_conflict(p_id uuid, p_date date, p_start time, p_end time, p_staff uuid, p_room text, p_supervisor uuid)
returns text
language sql stable security definer set search_path = public as $$
  select format('ชนกับการนิเทศของ%s วันเดียวกันเวลา %s–%s (%s)', sup_staff_name(b.staff_id),
    to_char(b.start_time, 'HH24:MI'), to_char(b.end_time, 'HH24:MI'),
    case when b.staff_id = p_staff then 'ครูคนเดียวกัน'
         when p_supervisor is not null and b.supervisor_id = p_supervisor then 'ผู้นิเทศคนเดียวกัน'
         else 'ห้อง ' || b.room_label end)
  from supervision_bookings b
  where b.id is distinct from p_id and b.obs_date = p_date and b.status in ('pending', 'confirmed', 'completed')
    and b.start_time < p_end and p_start < b.end_time
    and (b.staff_id = p_staff or replace(b.room_label, ' ', '') = replace(p_room, ' ', '')
      or (p_supervisor is not null and b.supervisor_id = p_supervisor))
  limit 1
$$;

-- ---------------------------------------------------------------------
-- จอง / แก้ไขการจอง
-- p = {staff_id (ผู้ประสานงานจองแทน), obs_date, period, start_time, end_time, classroom_id, room_label,
--      subject_id, subject_label, learning_area, topic, supervisor_id (ผู้ประสานงาน: อนุมัติทันที), admin_note}
-- ---------------------------------------------------------------------
create or replace function public.sup_save_booking(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := my_staff_id(); v_coord boolean := sup_is_coordinator(); v_old supervision_bookings;
  v_id uuid := p_id; v_staff uuid; v_date date; v_period smallint; v_start time; v_end time;
  v_year int; v_term smallint; v_sup uuid; v_status text; v_conflict text; v_hol text;
begin
  if v_me is null then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  if v_id is not null then
    select * into v_old from supervision_bookings where id = v_id for update;
    if v_old.id is null then raise exception 'ไม่พบรายการนิเทศ' using errcode = 'P0002'; end if;
    if not v_coord and (v_old.staff_id <> v_me or v_old.status not in ('pending', 'returned')) then
      raise exception 'แก้ไขได้เฉพาะรายการของตนเองที่รออนุมัติหรือถูกส่งกลับ' using errcode = '42501';
    end if;
    if v_old.status in ('completed', 'cancelled') then raise exception 'รายการนี้ปิดแล้ว แก้ไขไม่ได้' using errcode = '22023'; end if;
  end if;

  v_staff := case when v_coord then coalesce(nullif(p ->> 'staff_id', '')::uuid, v_old.staff_id, v_me) else v_me end;
  if not exists (select 1 from staff where id = v_staff and active) then raise exception 'ไม่พบครูที่เปิดใช้งาน' using errcode = '22023'; end if;

  begin v_date := (p ->> 'obs_date')::date; exception when others then v_date := null; end;
  if v_date is null then raise exception 'กรุณาเลือกวันที่นิเทศ' using errcode = '22023'; end if;
  if not v_coord and v_date < current_date then raise exception 'จองวันที่ย้อนหลังไม่ได้' using errcode = '22023'; end if;
  if extract(isodow from v_date) in (6, 7) then raise exception 'วันที่เลือกเป็นวันเสาร์/อาทิตย์' using errcode = '22023'; end if;
  select name into v_hol from holidays where date = v_date;
  if v_hol is not null then raise exception 'วันที่เลือกเป็นวันหยุด (%)', v_hol using errcode = '22023'; end if;

  v_period := nullif(nullif(p ->> 'period', ''), '0')::smallint;
  if v_period is not null then
    select start_time, end_time into v_start, v_end from periods where no = v_period;
    if v_start is null then raise exception 'ไม่พบคาบที่ %', v_period using errcode = '22023'; end if;
  else
    begin v_start := (p ->> 'start_time')::time; v_end := (p ->> 'end_time')::time; exception when others then v_start := null; end;
    if v_start is null or v_end is null or v_end <= v_start then raise exception 'กรุณาระบุเวลาเริ่ม–สิ้นสุด (นอกคาบเรียน)' using errcode = '22023'; end if;
  end if;
  if coalesce(trim(p ->> 'room_label'), '') = '' then raise exception 'กรุณาเลือกชั้น/ห้อง' using errcode = '22023'; end if;
  if coalesce(trim(p ->> 'subject_label'), '') = '' then raise exception 'กรุณาระบุรายวิชา' using errcode = '22023'; end if;

  select t.year, t.term into v_year, v_term from sup_term_of(v_date) t;

  -- ผู้ประสานงานเลือกผู้นิเทศได้ทันที (= อนุมัติ)
  v_sup := case when v_coord then coalesce(nullif(p ->> 'supervisor_id', '')::uuid, case when v_old.status = 'confirmed' then v_old.supervisor_id end) end;
  if v_sup is not null and not exists (select 1 from supervision_supervisors s join staff st on st.id = s.staff_id
      where s.staff_id = v_sup and s.year = v_year and st.active) then
    raise exception 'ผู้นิเทศที่เลือกไม่อยู่ในรายชื่อผู้นิเทศปีการศึกษา %', v_year using errcode = '22023';
  end if;
  if v_sup = v_staff then raise exception 'ผู้นิเทศต้องไม่ใช่ครูผู้รับการนิเทศ' using errcode = '22023'; end if;
  if v_id is not null and exists (select 1 from supervision_evaluations where booking_id = v_id and supervisor_id is distinct from v_sup) then
    raise exception 'ผู้นิเทศเริ่มบันทึกผลประเมินแล้ว เปลี่ยนผู้นิเทศไม่ได้' using errcode = '22023';
  end if;
  v_status := case when v_sup is not null then 'confirmed' else 'pending' end;

  v_conflict := sup_conflict(v_id, v_date, v_start, v_end, v_staff, trim(p ->> 'room_label'), v_sup);
  if v_conflict is not null then raise exception '%', v_conflict using errcode = '23P01'; end if;

  if v_id is null then
    insert into supervision_bookings (year, term, staff_id, obs_date, period, start_time, end_time, classroom_id, room_label,
      subject_id, subject_label, learning_area, topic, status, supervisor_id, admin_note, created_by)
    values (v_year, v_term, v_staff, v_date, v_period, v_start, v_end, nullif(p ->> 'classroom_id', '')::int, left(trim(p ->> 'room_label'), 60),
      nullif(p ->> 'subject_id', '')::int, left(trim(p ->> 'subject_label'), 200), left(nullif(trim(p ->> 'learning_area'), ''), 200),
      left(nullif(trim(p ->> 'topic'), ''), 300), v_status, v_sup,
      case when v_coord then left(nullif(trim(p ->> 'admin_note'), ''), 1000) end, v_me)
    returning id into v_id;
    perform sup_event(v_id, case when v_sup is null then 'book' else 'approve' end,
      case when v_sup is not null then 'ผู้นิเทศ ' || sup_staff_name(v_sup) end);
  else
    update supervision_bookings set year = v_year, term = v_term, staff_id = v_staff, obs_date = v_date, period = v_period,
      start_time = v_start, end_time = v_end, classroom_id = nullif(p ->> 'classroom_id', '')::int, room_label = left(trim(p ->> 'room_label'), 60),
      subject_id = nullif(p ->> 'subject_id', '')::int, subject_label = left(trim(p ->> 'subject_label'), 200),
      learning_area = left(nullif(trim(p ->> 'learning_area'), ''), 200), topic = left(nullif(trim(p ->> 'topic'), ''), 300),
      status = v_status, supervisor_id = v_sup,
      admin_note = case when v_coord then left(nullif(trim(p ->> 'admin_note'), ''), 1000) else admin_note end,
      updated_at = now()
    where id = v_id;
    perform sup_event(v_id, 'edit', null);
  end if;
  return v_id;
end $$;

-- ผู้ประสานงาน: อนุมัติ + มอบหมายผู้นิเทศ (หรือเปลี่ยนผู้นิเทศ) / ส่งกลับให้ครูแก้ไข
create or replace function public.sup_decide(p_id uuid, p_approve boolean, p_supervisor uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_b supervision_bookings; v_conflict text; v_action text;
begin
  if not sup_is_coordinator() then raise exception 'อนุมัติได้เฉพาะผู้อำนวยการหรือฝ่ายวิชาการ' using errcode = '42501'; end if;
  select * into v_b from supervision_bookings where id = p_id for update;
  if v_b.id is null then raise exception 'ไม่พบรายการนิเทศ' using errcode = 'P0002'; end if;
  if v_b.status not in ('pending', 'returned', 'confirmed') then raise exception 'รายการนี้ปิดแล้ว' using errcode = '22023'; end if;
  if p_approve then
    if p_supervisor is null then raise exception 'กรุณาเลือกผู้นิเทศ' using errcode = '22023'; end if;
    if p_supervisor = v_b.staff_id then raise exception 'ผู้นิเทศต้องไม่ใช่ครูผู้รับการนิเทศ' using errcode = '22023'; end if;
    if not exists (select 1 from supervision_supervisors s join staff st on st.id = s.staff_id
        where s.staff_id = p_supervisor and s.year = v_b.year and st.active) then
      raise exception 'ผู้นิเทศที่เลือกไม่อยู่ในรายชื่อผู้นิเทศปีการศึกษา %', v_b.year using errcode = '22023';
    end if;
    if exists (select 1 from supervision_evaluations where booking_id = p_id and supervisor_id is distinct from p_supervisor) then
      raise exception 'ผู้นิเทศคนเดิมเริ่มบันทึกผลประเมินแล้ว เปลี่ยนผู้นิเทศไม่ได้' using errcode = '22023';
    end if;
    v_conflict := sup_conflict(p_id, v_b.obs_date, v_b.start_time, v_b.end_time, v_b.staff_id, v_b.room_label, p_supervisor);
    if v_conflict is not null then raise exception '%', v_conflict using errcode = '23P01'; end if;
    v_action := case when v_b.status = 'confirmed' then 'reassign' else 'approve' end;
    update supervision_bookings set status = 'confirmed', supervisor_id = p_supervisor,
      admin_note = coalesce(nullif(trim(p_note), ''), admin_note), updated_at = now() where id = p_id;
    perform sup_event(p_id, v_action, 'ผู้นิเทศ ' || sup_staff_name(p_supervisor) || coalesce(' · ' || nullif(trim(p_note), ''), ''));
  else
    if coalesce(trim(p_note), '') = '' then raise exception 'กรุณาระบุสิ่งที่ต้องแก้ไข' using errcode = '22023'; end if;
    if exists (select 1 from supervision_evaluations where booking_id = p_id) then
      raise exception 'รายการนี้เริ่มบันทึกผลประเมินแล้ว ส่งกลับไม่ได้' using errcode = '22023';
    end if;
    update supervision_bookings set status = 'returned', supervisor_id = null, admin_note = trim(p_note), updated_at = now() where id = p_id;
    perform sup_event(p_id, 'return', p_note);
  end if;
  return v_b.staff_id;
end $$;

-- ยกเลิก: ครู (ของตนเอง ก่อนวันนิเทศ และยังไม่มีผลประเมิน) หรือผู้ประสานงาน
create or replace function public.sup_cancel(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_b supervision_bookings;
begin
  select * into v_b from supervision_bookings where id = p_id for update;
  if v_b.id is null then raise exception 'ไม่พบรายการนิเทศ' using errcode = 'P0002'; end if;
  if not sup_is_coordinator() and (v_b.staff_id <> my_staff_id() or v_b.obs_date < current_date) then
    raise exception 'ยกเลิกได้เฉพาะรายการของตนเองก่อนถึงวันนิเทศ' using errcode = '42501';
  end if;
  if v_b.status in ('completed', 'cancelled') then raise exception 'รายการนี้ปิดแล้ว' using errcode = '22023'; end if;
  if exists (select 1 from supervision_evaluations where booking_id = p_id) then
    raise exception 'รายการนี้เริ่มบันทึกผลประเมินแล้ว ยกเลิกไม่ได้' using errcode = '22023';
  end if;
  update supervision_bookings set status = 'cancelled', updated_at = now() where id = p_id;
  perform sup_event(p_id, 'cancel', p_note);
end $$;

-- ลบถาวร (ผู้ประสานงาน) — คืนรหัสไฟล์ใน Drive ให้เซิร์ฟเวอร์ลบต่อ
create or replace function public.sup_delete(p_id uuid) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_b supervision_bookings; v_files text[];
begin
  if not sup_is_coordinator() then raise exception 'ลบได้เฉพาะผู้อำนวยการหรือฝ่ายวิชาการ' using errcode = '42501'; end if;
  select * into v_b from supervision_bookings where id = p_id for update;
  if v_b.id is null then raise exception 'ไม่พบรายการนิเทศ' using errcode = 'P0002'; end if;
  select coalesce(array_agg(drive_file_id) filter (where drive_file_id is not null), '{}') into v_files from supervision_files where booking_id = p_id;
  delete from supervision_bookings where id = p_id;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'supervision_bookings', p_id::text, 'delete',
    format('%s %s %s', sup_staff_name(v_b.staff_id), v_b.obs_date, v_b.subject_label));
  return v_files;
end $$;

-- ---------------------------------------------------------------------
-- เอกสารประกอบการนิเทศ
-- ---------------------------------------------------------------------
-- มีแผนการสอนแล้ว (ไฟล์ หรือเลือกจากคลังแผนฯ) → รอผู้นิเทศตรวจ
create or replace function public.sup_docs_ready(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_b supervision_bookings;
begin
  select * into v_b from supervision_bookings where id = p_id;
  if coalesce(v_b.doc_status, 'revision') = 'revision'
     and (v_b.plan_work_id is not null or exists (select 1 from supervision_files where booking_id = p_id and kind = 'plan')) then
    update supervision_bookings set doc_status = 'pending', updated_at = now() where id = p_id;
    insert into supervision_events (booking_id, owner_id, actor_id, actor_name, action)
    values (p_id, v_b.staff_id, v_b.staff_id, sup_staff_name(v_b.staff_id), 'docs');
  end if;
end $$;

-- ส่ง/แก้ข้อมูลเอกสาร (ลิงก์คลิป แผนจากคลัง หมายเหตุ) — เจ้าของ รายการอนุมัติแล้ว เอกสารยังไม่ผ่าน
create or replace function public.sup_save_docs(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_b supervision_bookings; v_url text := trim(coalesce(p ->> 'video_url', '')); v_plan uuid := nullif(p ->> 'plan_work_id', '')::uuid;
begin
  select * into v_b from supervision_bookings where id = p_id for update;
  if v_b.id is null or v_b.staff_id <> my_staff_id() then raise exception 'ส่งเอกสารได้เฉพาะรายการของตนเอง' using errcode = '42501'; end if;
  if v_b.status <> 'confirmed' then raise exception 'ส่งเอกสารได้เมื่อการจองได้รับอนุมัติแล้ว' using errcode = '22023'; end if;
  if v_b.doc_status = 'passed' then raise exception 'เอกสารผ่านการตรวจแล้ว แก้ไขไม่ได้' using errcode = '22023'; end if;
  if v_url <> '' and v_url !~* '^https://(www\.|m\.)?(youtube\.com|youtu\.be|drive\.google\.com)/\S+$' then
    raise exception 'ลิงก์คลิปต้องเป็น YouTube หรือ Google Drive' using errcode = '22023';
  end if;
  if v_plan is not null and not exists (select 1 from work_submissions where id = v_plan and staff_id = v_b.staff_id and kind = 'lesson_plan') then
    raise exception 'ไม่พบแผนการจัดการเรียนรู้ที่เลือก' using errcode = '22023';
  end if;
  update supervision_bookings set video_url = nullif(left(v_url, 1000), ''), plan_work_id = v_plan,
    doc_note = left(nullif(trim(p ->> 'doc_note'), ''), 2000), updated_at = now() where id = p_id;
  if v_b.doc_status = 'revision' then update supervision_bookings set doc_status = null where id = p_id; end if;
  perform sup_docs_ready(p_id);
end $$;

-- อัปโหลดไฟล์ได้หรือไม่ (ใช้ก่อนเปิดการอัปโหลด)
create or replace function public.sup_can_upload(p_id uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from supervision_bookings b where b.id = p_id and b.staff_id = my_staff_id() and (
    (p_kind in ('plan', 'media', 'other') and b.status = 'confirmed' and coalesce(b.doc_status, '') <> 'passed')
    or (p_kind = 'photo' and b.status in ('confirmed', 'completed') and b.obs_date <= current_date
        and (select count(*) from supervision_files f where f.booking_id = b.id and f.kind = 'photo') < 4)))
$$;

-- บันทึกไฟล์ที่อัปโหลดเข้า Drive แล้ว (เซิร์ฟเวอร์เรียกด้วย service role หลังตรวจ metadata)
create or replace function public.sup_add_file(p_id uuid, p_kind text, p_drive_file_id text, p_name text, p_size bigint, p_actor uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_b supervision_bookings; v_file uuid;
begin
  select * into v_b from supervision_bookings where id = p_id for update;
  if v_b.id is null or v_b.staff_id <> p_actor then raise exception 'ไม่พบรายการนิเทศ' using errcode = '42501'; end if;
  if p_kind in ('plan', 'media', 'other') then
    if v_b.status <> 'confirmed' or v_b.doc_status = 'passed' then raise exception 'ส่งเอกสารเพิ่มไม่ได้' using errcode = '22023'; end if;
    if p_kind = 'other' and (select count(*) from supervision_files where booking_id = p_id and kind = 'other') >= 5 then
      raise exception 'เอกสารเพิ่มเติมแนบได้ไม่เกิน 5 ไฟล์' using errcode = '22023';
    end if;
  elsif p_kind = 'photo' then
    if v_b.status not in ('confirmed', 'completed') or v_b.obs_date > current_date then
      raise exception 'อัปโหลดภาพได้ตั้งแต่วันนิเทศ' using errcode = '22023';
    end if;
    if (select count(*) from supervision_files where booking_id = p_id and kind = 'photo') >= 4 then
      raise exception 'ภาพกิจกรรมได้ไม่เกิน 4 ภาพ' using errcode = '22023';
    end if;
  else
    raise exception 'ประเภทไฟล์ไม่ถูกต้อง' using errcode = '22023';
  end if;
  insert into supervision_files (booking_id, staff_id, kind, drive_file_id, name, size) values (p_id, v_b.staff_id, p_kind, p_drive_file_id, p_name, p_size)
  returning id into v_file;
  insert into supervision_events (booking_id, owner_id, actor_id, actor_name, action, note)
  values (p_id, v_b.staff_id, p_actor, sup_staff_name(p_actor), case when p_kind = 'photo' then 'photo' else 'file' end, p_name);
  if p_kind <> 'photo' then
    if v_b.doc_status = 'revision' then update supervision_bookings set doc_status = null where id = p_id; end if;
    perform sup_docs_ready(p_id);
  end if;
  return v_file;
end $$;

-- ลบไฟล์ของตนเอง (เอกสาร: ก่อนผ่านการตรวจ · ภาพ: ได้ตลอด) — คืนรหัสไฟล์ใน Drive
create or replace function public.sup_remove_file(p_file uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_f supervision_files; v_b supervision_bookings;
begin
  select * into v_f from supervision_files where id = p_file;
  select * into v_b from supervision_bookings where id = v_f.booking_id for update;
  if v_b.id is null or (v_b.staff_id <> my_staff_id() and not sup_is_coordinator()) then
    raise exception 'ลบได้เฉพาะไฟล์ของตนเอง' using errcode = '42501';
  end if;
  if v_f.kind <> 'photo' and v_b.doc_status = 'passed' and not sup_is_coordinator() then
    raise exception 'เอกสารผ่านการตรวจแล้ว ลบไม่ได้' using errcode = '22023';
  end if;
  delete from supervision_files where id = p_file;
  perform sup_event(v_b.id, 'unfile', v_f.name);
  -- ลบแผนจนไม่เหลือ → กลับเป็นยังไม่ส่ง
  if v_f.kind = 'plan' and v_b.doc_status = 'pending' and v_b.plan_work_id is null
     and not exists (select 1 from supervision_files where booking_id = v_b.id and kind = 'plan') then
    update supervision_bookings set doc_status = null where id = v_b.id;
  end if;
  return v_f.drive_file_id;
end $$;

-- ผู้นิเทศ (หรือผู้ประสานงาน) ตรวจเอกสาร: ผ่าน / ให้แก้ไข
create or replace function public.sup_review_docs(p_id uuid, p_pass boolean, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_b supervision_bookings;
begin
  select * into v_b from supervision_bookings where id = p_id for update;
  if v_b.id is null then raise exception 'ไม่พบรายการนิเทศ' using errcode = 'P0002'; end if;
  if v_b.supervisor_id is distinct from my_staff_id() and not sup_is_coordinator() then
    raise exception 'ตรวจได้เฉพาะผู้นิเทศที่ได้รับมอบหมาย' using errcode = '42501';
  end if;
  if v_b.doc_status is null then raise exception 'ครูยังไม่ได้ส่งแผนการสอน' using errcode = '22023'; end if;
  if not p_pass and coalesce(trim(p_note), '') = '' then raise exception 'กรุณาระบุสิ่งที่ต้องแก้ไข' using errcode = '22023'; end if;
  update supervision_bookings set doc_status = case when p_pass then 'passed' else 'revision' end,
    doc_review_note = nullif(left(trim(coalesce(p_note, '')), 2000), ''), doc_reviewed_at = now(), updated_at = now() where id = p_id;
  perform sup_event(p_id, case when p_pass then 'docs_pass' else 'docs_revision' end, p_note);
  return v_b.staff_id;
end $$;

-- ---------------------------------------------------------------------
-- ประเมิน
-- ---------------------------------------------------------------------
-- คำถามของแบบประเมิน: [{id: "1.2", topic, sub}]
create or replace function public.sup_form_questions(p_items jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.n || '.' || s.m, 'topic', t.item ->> 'topic', 'sub', s.sub) order by t.n, s.m), '[]')
  from jsonb_array_elements(p_items) with ordinality t(item, n)
  cross join lateral jsonb_array_elements_text(t.item -> 'subs') with ordinality s(sub, m)
$$;

create or replace function public.sup_rating(p_percent numeric, p_form integer) returns text
language sql stable security definer set search_path = public as $$
  select case when p_percent >= coalesce(f.excellent, 90) then 'ดีเยี่ยม' when p_percent >= coalesce(f.very_good, 80) then 'ดีมาก'
              when p_percent >= coalesce(f.good, 70) then 'ดี' else 'พอใช้' end
  from (select 1) x left join supervision_forms f on f.id = p_form
$$;

-- ผู้นิเทศบันทึกผล: p = {scores: {id: 1–5}, strengths, improvements, suggestions} · p_publish = ประกาศผล
create or replace function public.sup_save_evaluation(p_id uuid, p jsonb, p_publish boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_b supervision_bookings; v_e supervision_evaluations; v_form supervision_forms; v_q jsonb; v_scores jsonb := '{}';
  v_sections jsonb; v_raw int := 0; v_max int := 0; v_answered int := 0; v_total int; v_pct numeric; r jsonb; v_s int;
begin
  select * into v_b from supervision_bookings where id = p_id for update;
  if v_b.id is null then raise exception 'ไม่พบรายการนิเทศ' using errcode = 'P0002'; end if;
  if v_b.supervisor_id is distinct from my_staff_id() then raise exception 'บันทึกผลได้เฉพาะผู้นิเทศที่ได้รับมอบหมาย' using errcode = '42501'; end if;
  if v_b.status not in ('confirmed', 'completed') then raise exception 'รายการนี้ยังไม่พร้อมประเมิน' using errcode = '22023'; end if;
  select * into v_e from supervision_evaluations where booking_id = p_id for update;
  if v_e.status = 'published' then raise exception 'ประกาศผลแล้ว แก้ไขไม่ได้ (ติดต่อฝ่ายวิชาการเพื่อยกเลิกการประกาศ)' using errcode = '22023'; end if;

  -- ใช้ชุดคำถามเดิมของร่าง ไม่มีร่างใช้แบบประเมินที่เปิดใช้
  if v_e.booking_id is not null and jsonb_array_length(v_e.questions) > 0 then
    v_q := v_e.questions; select * into v_form from supervision_forms where id = v_e.form_id;
  else
    select * into v_form from supervision_forms where active limit 1;
    if v_form.id is null then raise exception 'ยังไม่ได้เปิดใช้แบบประเมิน (ตั้งค่า › แบบประเมิน)' using errcode = '22023'; end if;
    v_q := sup_form_questions(v_form.items);
  end if;
  v_total := jsonb_array_length(v_q);
  if v_total = 0 then raise exception 'แบบประเมินไม่มีข้อคำถาม' using errcode = '22023'; end if;

  for r in select * from jsonb_array_elements(v_q) loop
    v_s := case when (p -> 'scores' ->> (r ->> 'id')) ~ '^[1-5]$' then (p -> 'scores' ->> (r ->> 'id'))::int end;
    if v_s is not null then v_scores := v_scores || jsonb_build_object(r ->> 'id', v_s); v_raw := v_raw + v_s; v_answered := v_answered + 1; end if;
  end loop;
  v_max := v_answered * 5;
  if p_publish then
    if v_answered < v_total then raise exception 'ให้คะแนนยังไม่ครบ (% จาก % ข้อ)', v_answered, v_total using errcode = '22023'; end if;
    if coalesce(trim(p ->> 'strengths'), '') = '' or coalesce(trim(p ->> 'improvements'), '') = '' or coalesce(trim(p ->> 'suggestions'), '') = '' then
      raise exception 'กรุณากรอกจุดเด่น สิ่งที่ควรพัฒนา และข้อเสนอแนะ ให้ครบก่อนประกาศผล' using errcode = '22023';
    end if;
    if v_b.obs_date > current_date then raise exception 'ประกาศผลได้ตั้งแต่วันนิเทศ' using errcode = '22023'; end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('topic', topic, 'score', sc, 'max', mx, 'percent', round(sc * 100.0 / nullif(mx, 0), 2)) order by ord), '[]')
  into v_sections from (
    select q ->> 'topic' as topic, min(n) as ord, sum((v_scores ->> (q ->> 'id'))::int) as sc, count(v_scores ->> (q ->> 'id')) * 5 as mx
    from jsonb_array_elements(v_q) with ordinality x(q, n) group by q ->> 'topic') g;
  v_pct := case when v_max > 0 then round(v_raw * 100.0 / v_max, 2) end;

  insert into supervision_evaluations as e (booking_id, staff_id, supervisor_id, supervisor_name, form_id, questions, scores, sections,
    raw_score, max_score, percent, rating, strengths, improvements, suggestions, status, published_at)
  values (p_id, v_b.staff_id, v_b.supervisor_id, current_staff_name(), v_form.id, v_q, v_scores, v_sections, v_raw, v_max, v_pct,
    case when v_pct is not null then sup_rating(v_pct, v_form.id) end,
    left(nullif(trim(p ->> 'strengths'), ''), 5000), left(nullif(trim(p ->> 'improvements'), ''), 5000), left(nullif(trim(p ->> 'suggestions'), ''), 5000),
    case when p_publish then 'published' else 'draft' end, case when p_publish then now() end)
  on conflict (booking_id) do update set supervisor_name = excluded.supervisor_name, scores = excluded.scores, sections = excluded.sections,
    raw_score = excluded.raw_score, max_score = excluded.max_score, percent = excluded.percent, rating = excluded.rating,
    strengths = excluded.strengths, improvements = excluded.improvements, suggestions = excluded.suggestions,
    status = excluded.status, published_at = excluded.published_at, updated_at = now();
  if p_publish then
    update supervision_bookings set status = 'completed', updated_at = now() where id = p_id;
    perform sup_event(p_id, 'publish', format('ร้อยละ %s ระดับ%s', v_pct, sup_rating(v_pct, v_form.id)));
  end if;
  return v_b.staff_id;
end $$;

-- ยกเลิกการประกาศผล (ผู้ประสานงาน) — ให้ผู้นิเทศแก้ไขแล้วประกาศใหม่
create or replace function public.sup_unpublish(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not sup_is_coordinator() then raise exception 'ทำได้เฉพาะผู้อำนวยการหรือฝ่ายวิชาการ' using errcode = '42501'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'กรุณาระบุเหตุผล' using errcode = '22023'; end if;
  update supervision_evaluations set status = 'draft', published_at = null, acknowledged_at = null, updated_at = now()
  where booking_id = p_id and status = 'published' and not legacy_format;
  if not found then raise exception 'ไม่พบผลที่ประกาศแล้ว' using errcode = 'P0002'; end if;
  update supervision_bookings set status = 'confirmed', updated_at = now() where id = p_id;
  perform sup_event(p_id, 'unpublish', p_note);
end $$;

-- ครูรับทราบผล
create or replace function public.sup_acknowledge(p_id uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_sup uuid;
begin
  update supervision_evaluations set acknowledged_at = now(), teacher_note = left(nullif(trim(coalesce(p_note, '')), ''), 2000), updated_at = now()
  where booking_id = p_id and staff_id = my_staff_id() and status = 'published' and acknowledged_at is null
  returning supervisor_id into v_sup;
  if not found then raise exception 'ไม่พบผลการนิเทศที่รอรับทราบ' using errcode = 'P0002'; end if;
  perform sup_event(p_id, 'acknowledge', p_note);
  return v_sup;
end $$;

-- ---------------------------------------------------------------------
-- ตั้งค่า (ผู้ประสานงาน)
-- ---------------------------------------------------------------------
-- p = {name, items: [{topic, subs}], excellent, very_good, good} — แบบที่ใช้ประเมินแล้วแก้ข้อคำถามไม่ได้ (ทำสำเนาใหม่)
create or replace function public.sup_save_form(p_id integer, p jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_id integer := p_id; v_items jsonb; v_used boolean;
begin
  if not sup_is_coordinator() then raise exception 'ตั้งค่าได้เฉพาะผู้อำนวยการหรือฝ่ายวิชาการ' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('topic', left(trim(i ->> 'topic'), 200),
      'subs', (select coalesce(jsonb_agg(left(trim(s), 500)), '[]') from jsonb_array_elements_text(i -> 'subs') s where trim(s) <> ''))), '[]')
  into v_items from jsonb_array_elements(coalesce(p -> 'items', '[]')) i where trim(coalesce(i ->> 'topic', '')) <> '';
  if jsonb_array_length(sup_form_questions(v_items)) = 0 then raise exception 'กรุณาเพิ่มหัวข้อและข้อย่อยอย่างน้อย 1 ข้อ' using errcode = '22023'; end if;
  if v_id is null then
    insert into supervision_forms (name, items, excellent, very_good, good)
    values (trim(p ->> 'name'), v_items, coalesce((p ->> 'excellent')::numeric, 90), coalesce((p ->> 'very_good')::numeric, 80), coalesce((p ->> 'good')::numeric, 70))
    returning id into v_id;
  else
    select exists (select 1 from supervision_evaluations where form_id = v_id) into v_used;
    if v_used and (select items from supervision_forms where id = v_id) is distinct from v_items then
      raise exception 'แบบประเมินนี้ใช้ประเมินแล้ว แก้ข้อคำถามไม่ได้ — กด "ทำสำเนา" เพื่อสร้างรุ่นใหม่' using errcode = '22023';
    end if;
    update supervision_forms set name = trim(p ->> 'name'), items = v_items, excellent = coalesce((p ->> 'excellent')::numeric, excellent),
      very_good = coalesce((p ->> 'very_good')::numeric, very_good), good = coalesce((p ->> 'good')::numeric, good), updated_at = now()
    where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function public.sup_activate_form(p_id integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not sup_is_coordinator() then raise exception 'ตั้งค่าได้เฉพาะผู้อำนวยการหรือฝ่ายวิชาการ' using errcode = '42501'; end if;
  if not exists (select 1 from supervision_forms where id = p_id) then raise exception 'ไม่พบแบบประเมิน' using errcode = 'P0002'; end if;
  update supervision_forms set active = false where active and id <> p_id;
  update supervision_forms set active = true, updated_at = now() where id = p_id;
end $$;

create or replace function public.sup_delete_form(p_id integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not sup_is_coordinator() then raise exception 'ตั้งค่าได้เฉพาะผู้อำนวยการหรือฝ่ายวิชาการ' using errcode = '42501'; end if;
  if exists (select 1 from supervision_forms where id = p_id and active) then raise exception 'ลบแบบที่เปิดใช้อยู่ไม่ได้' using errcode = '22023'; end if;
  if exists (select 1 from supervision_evaluations where form_id = p_id) then raise exception 'แบบประเมินนี้ใช้ประเมินแล้ว ลบไม่ได้' using errcode = '22023'; end if;
  delete from supervision_forms where id = p_id;
end $$;

-- รายชื่อผู้นิเทศของปีการศึกษา: p = [{staff_id, duty}] (แทนที่ทั้งชุด)
create or replace function public.sup_set_supervisors(p_year integer, p jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if not sup_is_coordinator() then raise exception 'ตั้งค่าได้เฉพาะผู้อำนวยการหรือฝ่ายวิชาการ' using errcode = '42501'; end if;
  delete from supervision_supervisors where year = p_year;
  insert into supervision_supervisors (year, staff_id, duty, sort)
  select p_year, (x ->> 'staff_id')::uuid, left(nullif(trim(x ->> 'duty'), ''), 100), (n - 1)::smallint
  from jsonb_array_elements(p) with ordinality t(x, n)
  where exists (select 1 from staff where id = (x ->> 'staff_id')::uuid)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'supervision_supervisors', p_year::text, 'update', format('ผู้นิเทศ %s คน', v_n));
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- แบบประเมินตั้งต้น (2 ชุดที่ใช้ในระบบเดิม) — ชุดล่าสุดเปิดใช้
-- ---------------------------------------------------------------------
insert into public.supervision_forms (name, items, active) values
('แบบนิเทศชั้นเรียน 4 ด้าน 20 ข้อ', '[
  {"topic": "สภาพห้องเรียน", "subs": ["ห้องเรียนสะอาด เรียบร้อย", "การจัดบรรยากาศในห้องเรียนเป็นบรรยากาศทางวิชาการ", "มีป้ายแสดงข้อมูลสถิติของห้องเรียนที่เป็นปัจจุบัน", "มีสัญลักษณ์ชาติ ศาสนา พระมหากษัตริย์", "มีการจัดมุมวิชาการ หรือมุมประสบการณ์ทางการเรียนรู้"]},
  {"topic": "การจัดบรรยากาศและบริหารชั้นเรียน", "subs": ["การตรงต่อเวลา", "การควบคุมความเป็นระเบียบในชั้นเรียน", "การให้คำปรึกษาแก่ผู้เรียนในชั้นเรียน", "การรักษาความสะอาดในชั้นเรียน"]},
  {"topic": "พฤติกรรมของครู", "subs": ["มีการเตรียมการสอน และบันทึกการสอน", "มีสื่อ อุปกรณ์การสอน และมีร่องรอยการใช้", "ควบคุมดูแลการจัดห้องเรียนให้มีบรรยากาศแห่งการเรียนรู้", "พูดด้วยน้ำเสียงน่าฟังและเร้าความสนใจของนักเรียน", "แต่งกายเหมาะสมกับสภาพความเป็นครู"]},
  {"topic": "พฤติกรรมของนักเรียน", "subs": ["กล้าพูดกล้าคุยกับคนแปลกหน้าและกล้าซักถามครูผู้สอน", "กระตือรือร้นที่จะเรียนรู้", "มีความสนุกสนาน ร่าเริง แจ่มใส", "สนใจปฏิบัติกิจกรรมที่ได้รับมอบหมาย", "แต่งกายสะอาด เรียบร้อย", "มีระเบียบวินัยดี และมีมารยาทเรียบร้อย"]}
]'::jsonb, not exists (select 1 from public.supervision_forms where active)),
('แบบนิเทศการจัดการเรียนรู้ 5 ด้าน 19 ข้อ', '[
  {"topic": "บุคลิกภาพ", "subs": ["การแต่งกายสุภาพ เหมาะสม", "การใช้น้ำเสียง มีความชัดเจน", "ความเชื่อมั่นใจตนเอง", "การใช้ภาษาสื่อสารและสร้างบรรยากาศการเรียนรู้"]},
  {"topic": "การดำเนินการสอน", "subs": ["วางแผนการจัดการเรียนรู้สอดคล้องกับมาตรฐานการเรียนรู้ตัวชี้วัด/ผลการเรียนรู้", "เนื้อหาสอดคล้องกับจุดประสงค์การเรียนรู้", "การสอดแทรกความรู้ทั่วไปและคุณธรรม จริยธรรม", "การใช้วิธีการสอนที่เหมาะสมน่าสนใจ (การบรรยาย, การสาธิต, เรียนเป็นกลุ่ม, การรายงานหน้าชั้น, การค้นคว้านอกห้อง, การปฏิบัติจริง ฯลฯ)", "มีการตั้งคำถามที่กระตุ้นผู้เรียนใช้กระบวนการคิดและร่วมแสดงความคิดเห็น", "การสรุปเนื้อหา ได้ตรงตามจุดประสงค์"]},
  {"topic": "การใช้สื่อและนวัตกรรมการเรียนรู้", "subs": ["ใช้สื่อการสอนที่สอดคล้องตามตัวชี้วัด", "ใช้สื่อที่มีความถูกต้อง ทันสมัย", "ใช้สื่อหรือตัวอย่างที่หลากหลายในการจัดการเรียนรู้"]},
  {"topic": "การวัดและประเมินผล", "subs": ["สอดคล้องและครอบคลุมจุดประสงค์", "การประเมินผลตามสภาพจริง (สอบปรนัย, สอบอัตนัย, สอบปฏิบัติ, การรายงาน, การมอบหมายงาน, การทำแบบฝึกหัด, สังเกตพฤติกรรม)"]},
  {"topic": "การจัดบรรยากาศและบริหารชั้นเรียน", "subs": ["การตรงต่อเวลา", "การควบคุมความเป็นระเบียบในชั้นเรียน", "การให้คำปรึกษาแก่ผู้เรียนในชั้นเรียน", "การรักษาความสะอาดในชั้นเรียน"]}
]'::jsonb, false)
on conflict (name) do nothing;

-- ---------------------------------------------------------------------
-- สิทธิ์ (RLS)
-- ---------------------------------------------------------------------
alter table public.supervision_forms enable row level security;
alter table public.supervision_supervisors enable row level security;
alter table public.supervision_bookings enable row level security;
alter table public.supervision_files enable row level security;
alter table public.supervision_evaluations enable row level security;
alter table public.supervision_events enable row level security;

-- แบบประเมิน รายชื่อผู้นิเทศ และตารางนิเทศ (วัน เวลา ห้อง วิชา) — บุคลากรที่เข้าระบบเห็นได้ (ปฏิทินนิเทศ)
drop policy if exists supervision_forms_read on public.supervision_forms;
create policy supervision_forms_read on public.supervision_forms for select to authenticated using (true);
drop policy if exists supervision_supervisors_read on public.supervision_supervisors;
create policy supervision_supervisors_read on public.supervision_supervisors for select to authenticated using (true);
drop policy if exists supervision_bookings_read on public.supervision_bookings;
create policy supervision_bookings_read on public.supervision_bookings for select to authenticated
  using ((select public.my_staff_id()) is not null);
-- ไฟล์ ภาพ ผลประเมิน และประวัติ: เจ้าของ ผู้นิเทศของรายการ และผู้เห็นทั้งหมด
drop policy if exists supervision_files_read on public.supervision_files;
create policy supervision_files_read on public.supervision_files for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.sup_can_view_all()) or public.sup_can_see(booking_id));
drop policy if exists supervision_evaluations_read on public.supervision_evaluations;
create policy supervision_evaluations_read on public.supervision_evaluations for select to authenticated
  using ((staff_id = (select public.my_staff_id()) and status = 'published') or supervisor_id = (select public.my_staff_id())
    or (select public.sup_can_view_all()));
drop policy if exists supervision_events_read on public.supervision_events;
create policy supervision_events_read on public.supervision_events for select to authenticated
  using (owner_id = (select public.my_staff_id()) or (select public.sup_can_view_all()) or public.sup_can_see(booking_id));

grant select on public.supervision_forms, public.supervision_supervisors, public.supervision_bookings, public.supervision_files,
  public.supervision_evaluations, public.supervision_events to authenticated;
grant select, insert, update, delete on public.supervision_forms, public.supervision_supervisors, public.supervision_bookings,
  public.supervision_files, public.supervision_evaluations, public.supervision_events to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
-- บันทึกไฟล์/เหตุการณ์ได้เฉพาะเซิร์ฟเวอร์และฟังก์ชันภายใน
revoke execute on function public.sup_add_file(uuid, text, text, text, bigint, uuid) from authenticated;
grant execute on function public.sup_add_file(uuid, text, text, text, bigint, uuid) to service_role;
revoke execute on function public.sup_event(uuid, text, text) from authenticated;
revoke execute on function public.sup_docs_ready(uuid) from authenticated;
