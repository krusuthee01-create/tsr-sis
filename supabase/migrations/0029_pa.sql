-- =====================================================================
-- ระยะที่ 5: ระบบส่งงานและประเมิน วPA (ย้ายจากระบบ GAS "ระบบส่งงานและประเมิน วPA ดิจิทัล")
-- ต่อปีงบประมาณ: PA1 ข้อตกลง → PA2 รายงานผล + คณะกรรมการ 3 ท่านประเมินตามแบบ PA2 → ยืนยันผล → PA3 ใบสรุป
-- คะแนน: ส่วนที่ 1 = ผลรวมระดับ 15 ตัวชี้วัด (1–4, เต็ม 60) · ส่วนที่ 2 = วิธีดำเนินการ 20 + เชิงปริมาณ 10 + เชิงคุณภาพ 10
-- ผ่านเกณฑ์ = กรรมการทุกคน ≥ 70 และค่าเฉลี่ย ≥ 70
-- ไม่มีรหัสผ่านแยก: ใช้บัญชีบุคลากรของระบบ · ผู้ทรงคุณวุฒิภายนอกไม่มีบัญชี ผู้ดูแลกรอกคะแนนแทน
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

create table if not exists public.pa_settings (
  year integer primary key check (year between 2500 and 2700),   -- ปีงบประมาณ พ.ศ.
  is_current boolean not null default false,
  is_open boolean not null default true,                         -- สวิตช์หลัก
  pa1_mode text not null default 'open' check (pa1_mode in ('open', 'closed', 'auto')),
  pa1_start date, pa1_end date,
  pa2_mode text not null default 'closed' check (pa2_mode in ('open', 'closed', 'auto')),
  pa2_start date, pa2_end date,
  pa3_mode text not null default 'closed' check (pa3_mode in ('open', 'closed', 'auto')),
  pa3_start date, pa3_end date,
  updated_at timestamptz not null default now()
);
create unique index if not exists pa_settings_one_current on public.pa_settings (is_current) where is_current;

-- ผู้ต้องส่ง วPA รายปี · evaluate = ประเมินโดยคณะกรรมการของโรงเรียน (รอง ผอ. ประเมินโดยเขต = false)
create table if not exists public.pa_members (
  year integer not null check (year between 2500 and 2700),
  staff_id uuid not null references public.staff(id) on delete cascade,
  evaluate boolean not null default true,
  learning_area text,
  primary key (year, staff_id)
);

-- ผู้ทรงคุณวุฒิภายนอก (ไม่มีบัญชีเข้าระบบ)
create table if not exists public.pa_externals (
  id serial primary key,
  name text not null unique check (length(trim(name)) between 2 and 200),
  position text,
  organization text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- คณะกรรมการ 3 ท่านต่อผู้รับการประเมิน (คนที่ 1 = ผอ. ประธานกรรมการโดยตำแหน่ง)
create table if not exists public.pa_committees (
  year integer not null check (year between 2500 and 2700),
  staff_id uuid not null references public.staff(id) on delete cascade,
  slot smallint not null check (slot between 1 and 3),
  member_staff uuid references public.staff(id) on delete cascade,
  member_external integer references public.pa_externals(id) on delete restrict,
  updated_by uuid references public.staff(id),
  updated_at timestamptz not null default now(),
  primary key (year, staff_id, slot),
  check (num_nonnulls(member_staff, member_external) = 1),
  check (member_staff is distinct from staff_id)
);
create index if not exists pa_committees_member_idx on public.pa_committees (member_staff, year);

create table if not exists public.pa_submissions (
  id uuid primary key default gen_random_uuid(),
  year integer not null check (year between 2500 and 2700),
  staff_id uuid not null references public.staff(id),
  round text not null check (round in ('PA1', 'PA2', 'PA3')),
  title text not null check (length(trim(title)) between 1 and 300),
  learning_area text,
  drive_file_id text unique,
  external_url text,
  file_name text,
  size bigint,
  status text not null default 'submitted' check (status in ('submitted', 'acknowledged', 'returned')),
  review_note text,
  reviewed_by uuid references public.staff(id),
  reviewed_at timestamptz,
  legacy_id text unique,
  created_by uuid references public.staff(id),
  created_at timestamptz not null default now(),
  check (drive_file_id is not null or external_url is not null)
);
create index if not exists pa_submissions_staff_idx on public.pa_submissions (staff_id, year, round);
create index if not exists pa_submissions_year_idx on public.pa_submissions (year, created_at desc);

-- คะแนนรายกรรมการ (ตามแบบ PA2) · legacy = นำเข้าจากระบบเดิม มีเฉพาะคะแนนรวม
create table if not exists public.pa_scores (
  year integer not null,
  staff_id uuid not null references public.staff(id) on delete cascade,
  slot smallint not null check (slot between 1 and 3),
  evaluator_staff uuid references public.staff(id),
  evaluator_external integer references public.pa_externals(id),
  evaluator_name text not null,
  workload_ok boolean,
  items jsonb not null default '{}',                     -- {"1_1": 4, …, "3_3": 3}
  part1 numeric(5,2) check (part1 between 0 and 60),
  method numeric(4,2) check (method between 0 and 20),
  quant numeric(4,2) check (quant between 0 and 10),
  qual numeric(4,2) check (qual between 0 and 10),
  total numeric(5,2) not null check (total between 0 and 100),
  strengths text,
  improvements text,
  comments text,
  legacy boolean not null default false,
  entered_by uuid references public.staff(id),            -- ผู้บันทึก (ผู้ดูแลกรอกแทน ≠ กรรมการ)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (year, staff_id, slot)
);

-- ผลสรุป (PA3) — ยืนยันผลแล้วครูจึงเห็นคะแนน และคะแนนถูกล็อก
create table if not exists public.pa_results (
  year integer not null,
  staff_id uuid not null references public.staff(id) on delete cascade,
  avg numeric(5,2) not null,
  passed boolean not null,
  confirmed_at timestamptz not null default now(),
  confirmed_by uuid references public.staff(id),
  acknowledged_at timestamptz,
  legacy boolean not null default false,
  primary key (year, staff_id)
);

create table if not exists public.pa_forms (
  id serial primary key,
  title text not null check (length(trim(title)) between 1 and 300),
  description text,
  drive_file_id text unique,
  external_url text,
  file_name text,
  sort smallint not null default 0,
  created_at timestamptz not null default now(),
  check (drive_file_id is not null or external_url is not null)
);

-- ---------------------------------------------------------------------
-- ฟังก์ชันช่วย
-- ---------------------------------------------------------------------
-- ผู้ดูแล วPA: ผอ. ผู้บริหาร ผู้ดูแลระบบ
create or replace function public.pa_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(is_director(), false) or has_any_role(array['admin', 'executive'])
$$;

create or replace function public.pa_admin_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from staff where active and approved and (saraban_role = 'director' or roles && array['admin', 'executive'])
$$;

-- ปีงบประมาณของวันที่ (เริ่ม 1 ต.ค.)
create or replace function public.pa_fiscal_year(d date) returns integer
language sql immutable set search_path = '' as $$
  select extract(year from d)::int + 543 + case when extract(month from d) >= 10 then 1 else 0 end
$$;

create or replace function public.pa_current_year() returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select year from pa_settings where is_current), pa_fiscal_year(current_date))
$$;

-- เป็นกรรมการของผู้รับการประเมินคนนี้ (ปีนี้)
create or replace function public.pa_is_committee(p_year integer, p_staff uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pa_committees where year = p_year and staff_id = p_staff and member_staff = my_staff_id())
$$;

-- เหตุผลที่รอบปิด (null = เปิดรับ)
create or replace function public.pa_round_closed(p_year integer, p_round text) returns text
language plpgsql stable security definer set search_path = public as $$
declare s pa_settings; v_mode text; v_start date; v_end date; v_today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  select * into s from pa_settings where year = p_year;
  if s.year is null then return 'ยังไม่ได้ตั้งค่ากำหนดการปีงบประมาณ ' || p_year; end if;
  if not s.is_open then return 'ปิดระบบรับงานชั่วคราว'; end if;
  case p_round
    when 'PA1' then v_mode := s.pa1_mode; v_start := s.pa1_start; v_end := s.pa1_end;
    when 'PA2' then v_mode := s.pa2_mode; v_start := s.pa2_start; v_end := s.pa2_end;
    when 'PA3' then v_mode := s.pa3_mode; v_start := s.pa3_start; v_end := s.pa3_end;
    else return 'รอบไม่ถูกต้อง';
  end case;
  if v_mode = 'closed' then return 'ปิดรับการส่ง ' || p_round; end if;
  if v_mode = 'auto' then
    if v_start is not null and v_today < v_start then return 'ยังไม่ถึงกำหนดเปิดรับ ' || p_round; end if;
    if v_end is not null and v_today > v_end then return 'หมดเขตการส่ง ' || p_round; end if;
  end if;
  return null;
end $$;

create or replace function public.pa_member_name(p_staff uuid, p_external integer) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select trim(coalesce(prefix, '') || first_name || ' ' || last_name) from staff where id = p_staff),
    (select name from pa_externals where id = p_external), '')
$$;

-- ---------------------------------------------------------------------
-- ตั้งค่า
-- ---------------------------------------------------------------------
-- p = {is_current, is_open, pa1_mode, pa1_start, pa1_end, pa2_…, pa3_…}
create or replace function public.pa_save_settings(p_year integer, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if not pa_is_admin() then raise exception 'ตั้งค่าได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  if p_year not between 2500 and 2700 then raise exception 'ปีงบประมาณไม่ถูกต้อง' using errcode = '22023'; end if;
  foreach r in array array['pa1', 'pa2', 'pa3'] loop
    if coalesce(p ->> (r || '_mode'), 'open') not in ('open', 'closed', 'auto') then raise exception 'โหมดไม่ถูกต้อง' using errcode = '22023'; end if;
    if nullif(p ->> (r || '_start'), '')::date > nullif(p ->> (r || '_end'), '')::date then
      raise exception 'วันเริ่มต้องไม่หลังวันสิ้นสุด (%)', upper(r) using errcode = '22023';
    end if;
    if p ->> (r || '_mode') = 'auto' and nullif(p ->> (r || '_start'), '') is null and nullif(p ->> (r || '_end'), '') is null then
      raise exception 'โหมดอัตโนมัติต้องระบุวันที่อย่างน้อย 1 วัน (%)', upper(r) using errcode = '22023';
    end if;
  end loop;
  if coalesce((p ->> 'is_current')::boolean, false) then update pa_settings set is_current = false where is_current and year <> p_year; end if;
  insert into pa_settings (year, is_current, is_open, pa1_mode, pa1_start, pa1_end, pa2_mode, pa2_start, pa2_end, pa3_mode, pa3_start, pa3_end, updated_at)
  values (p_year, coalesce((p ->> 'is_current')::boolean, false), coalesce((p ->> 'is_open')::boolean, true),
    coalesce(p ->> 'pa1_mode', 'open'), nullif(p ->> 'pa1_start', '')::date, nullif(p ->> 'pa1_end', '')::date,
    coalesce(p ->> 'pa2_mode', 'closed'), nullif(p ->> 'pa2_start', '')::date, nullif(p ->> 'pa2_end', '')::date,
    coalesce(p ->> 'pa3_mode', 'closed'), nullif(p ->> 'pa3_start', '')::date, nullif(p ->> 'pa3_end', '')::date, now())
  on conflict (year) do update set is_current = excluded.is_current, is_open = excluded.is_open,
    pa1_mode = excluded.pa1_mode, pa1_start = excluded.pa1_start, pa1_end = excluded.pa1_end,
    pa2_mode = excluded.pa2_mode, pa2_start = excluded.pa2_start, pa2_end = excluded.pa2_end,
    pa3_mode = excluded.pa3_mode, pa3_start = excluded.pa3_start, pa3_end = excluded.pa3_end, updated_at = now();
end $$;

-- เพิ่มผู้ต้องส่งจากบุคลากรที่ใช้งาน (ครู + รอง ผอ.; ไม่รวม ผอ. ครูผู้ช่วย ลูกจ้าง) — คืนจำนวนที่เพิ่ม
create or replace function public.pa_seed_members(p_year integer) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not pa_is_admin() then raise exception 'ทำได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  insert into pa_members (year, staff_id, evaluate, learning_area)
  select p_year, s.id, coalesce(s.position, '') not like 'รอง%', s.learning_area
  from staff s
  where s.active and s.approved and coalesce(s.saraban_role, '') <> 'director'
    and (coalesce(s.position, '') like 'ครู%' or coalesce(s.position, '') like 'รองผู้อำนวยการ%')
    and coalesce(s.position, '') not like 'ครูผู้ช่วย%' and coalesce(s.position, '') not like 'ครูอัตราจ้าง%'
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- p = [{staff_id, evaluate, learning_area}] — แทนที่รายชื่อทั้งปี (คนที่มีรายการส่ง/คะแนนแล้วลบไม่ได้)
create or replace function public.pa_save_members(p_year integer, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_keep uuid[];
begin
  if not pa_is_admin() then raise exception 'ทำได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  select coalesce(array_agg((e ->> 'staff_id')::uuid), '{}') into v_keep from jsonb_array_elements(p) e;
  if exists (select 1 from pa_members m where m.year = p_year and not (m.staff_id = any(v_keep))
      and (exists (select 1 from pa_submissions s where s.year = p_year and s.staff_id = m.staff_id)
        or exists (select 1 from pa_scores c where c.year = p_year and c.staff_id = m.staff_id))) then
    raise exception 'นำออกไม่ได้: บุคลากรบางคนมีรายการส่งงานหรือคะแนนในปีนี้แล้ว' using errcode = '22023';
  end if;
  delete from pa_members where year = p_year and not (staff_id = any(v_keep));
  delete from pa_committees where year = p_year and not (staff_id = any(v_keep));
  insert into pa_members (year, staff_id, evaluate, learning_area)
  select p_year, (e ->> 'staff_id')::uuid, coalesce((e ->> 'evaluate')::boolean, true), left(nullif(trim(e ->> 'learning_area'), ''), 200)
  from jsonb_array_elements(p) e
  on conflict (year, staff_id) do update set evaluate = excluded.evaluate, learning_area = excluded.learning_area;
end $$;

-- p = {id?, name, position, organization, active}
create or replace function public.pa_save_external(p jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_id integer := nullif(p ->> 'id', '')::integer;
begin
  if not pa_is_admin() then raise exception 'ทำได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  if length(trim(coalesce(p ->> 'name', ''))) < 2 then raise exception 'กรุณาระบุชื่อ-สกุล' using errcode = '22023'; end if;
  if v_id is null then
    insert into pa_externals (name, position, organization) values (trim(p ->> 'name'),
      left(nullif(trim(p ->> 'position'), ''), 200), left(nullif(trim(p ->> 'organization'), ''), 200)) returning id into v_id;
  else
    update pa_externals set name = trim(p ->> 'name'), position = left(nullif(trim(p ->> 'position'), ''), 200),
      organization = left(nullif(trim(p ->> 'organization'), ''), 200), active = coalesce((p ->> 'active')::boolean, true)
    where id = v_id;
  end if;
  return v_id;
exception when unique_violation then raise exception 'มีชื่อนี้อยู่แล้ว' using errcode = '23505';
end $$;

-- p = {"1": {"staff": uuid} | {"external": id} | null, "2": …, "3": …}
create or replace function public.pa_save_committee(p_year integer, p_staff uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare i int; v jsonb; v_ms uuid; v_me int; v_old pa_committees; v_seen text[] := '{}'; v_key text;
begin
  if not pa_is_admin() then raise exception 'แต่งตั้งกรรมการได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  if not exists (select 1 from pa_members where year = p_year and staff_id = p_staff) then
    raise exception 'ผู้รับการประเมินไม่อยู่ในรายชื่อผู้ต้องส่งปีนี้' using errcode = '22023';
  end if;
  if exists (select 1 from pa_results where year = p_year and staff_id = p_staff) then
    raise exception 'ยืนยันผลแล้ว เปลี่ยนกรรมการไม่ได้ (ยกเลิกการยืนยันผลก่อน)' using errcode = '22023';
  end if;
  for i in 1..3 loop
    v := p -> i::text;
    v_ms := nullif(v ->> 'staff', '')::uuid; v_me := nullif(v ->> 'external', '')::integer;
    if v_ms = p_staff then raise exception 'กรรมการต้องไม่ใช่ผู้รับการประเมิน' using errcode = '22023'; end if;
    v_key := coalesce('s' || v_ms::text, 'e' || v_me::text);
    if v_key is not null then
      if v_key = any(v_seen) then raise exception 'เลือกกรรมการซ้ำกัน' using errcode = '22023'; end if;
      v_seen := v_seen || v_key;
    end if;
    select * into v_old from pa_committees where year = p_year and staff_id = p_staff and slot = i;
    if (v_old.member_staff is distinct from v_ms or v_old.member_external is distinct from v_me)
       and exists (select 1 from pa_scores where year = p_year and staff_id = p_staff and slot = i) then
      raise exception 'กรรมการคนที่ % บันทึกคะแนนแล้ว เปลี่ยนตัวไม่ได้ (ลบคะแนนก่อน)', i using errcode = '22023';
    end if;
    if v_ms is null and v_me is null then
      delete from pa_committees where year = p_year and staff_id = p_staff and slot = i;
    else
      if v_ms is not null and not exists (select 1 from staff where id = v_ms and active) then
        raise exception 'ไม่พบบุคลากรที่เลือก (กรรมการคนที่ %)', i using errcode = '22023';
      end if;
      insert into pa_committees (year, staff_id, slot, member_staff, member_external, updated_by, updated_at)
      values (p_year, p_staff, i, v_ms, v_me, my_staff_id(), now())
      on conflict (year, staff_id, slot) do update set member_staff = excluded.member_staff,
        member_external = excluded.member_external, updated_by = excluded.updated_by, updated_at = now();
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- ส่งงาน
-- ---------------------------------------------------------------------
-- p = {year, round, title, learning_area, external_url} + ไฟล์ (drive_file_id, file_name, size) จากเซิร์ฟเวอร์เท่านั้น
create or replace function public.pa_submit_core(p_actor uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_year int := (p ->> 'year')::int; v_round text := p ->> 'round'; v_closed text; v_id uuid; v_url text := nullif(trim(p ->> 'external_url'), '');
begin
  if p_actor is null then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  if v_round not in ('PA1', 'PA2', 'PA3') then raise exception 'กรุณาเลือกรอบการส่งงาน' using errcode = '22023'; end if;
  if not exists (select 1 from pa_members where year = v_year and staff_id = p_actor) then
    raise exception 'ท่านไม่อยู่ในรายชื่อผู้ต้องส่ง วPA ปีงบประมาณ % (ติดต่อผู้ดูแล)', v_year using errcode = '42501';
  end if;
  v_closed := pa_round_closed(v_year, v_round);
  if v_closed is not null then raise exception '%', v_closed using errcode = '22023'; end if;
  if length(trim(coalesce(p ->> 'title', ''))) = 0 then raise exception 'กรุณาระบุชื่อเอกสาร' using errcode = '22023'; end if;
  if v_url is not null and v_url !~* '^https://\S+$' then raise exception 'ลิงก์ต้องขึ้นต้นด้วย https://' using errcode = '22023'; end if;
  if v_url is null and nullif(p ->> 'drive_file_id', '') is null then raise exception 'กรุณาแนบไฟล์หรือลิงก์อย่างน้อย 1 อย่าง' using errcode = '22023'; end if;
  insert into pa_submissions (year, staff_id, round, title, learning_area, drive_file_id, external_url, file_name, size, created_by)
  values (v_year, p_actor, v_round, left(trim(p ->> 'title'), 300), left(nullif(trim(p ->> 'learning_area'), ''), 200),
    nullif(p ->> 'drive_file_id', ''), left(v_url, 1000), left(nullif(p ->> 'file_name', ''), 250), nullif(p ->> 'size', '')::bigint, p_actor)
  returning id into v_id;
  return v_id;
end $$;

-- ส่งงานแบบลิงก์อย่างเดียว (ผู้ใช้เรียกเอง)
create or replace function public.pa_submit(p jsonb) returns uuid
language sql security definer set search_path = public as $$
  select pa_submit_core(my_staff_id(), p - 'drive_file_id' - 'file_name' - 'size')
$$;

-- เปิดอัปโหลดได้หรือไม่ (ก่อนขอ upload session)
create or replace function public.pa_can_submit(p_year integer, p_round text) returns text
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pa_members where year = p_year and staff_id = my_staff_id())
    then 'ท่านไม่อยู่ในรายชื่อผู้ต้องส่ง วPA ปีนี้' else pa_round_closed(p_year, p_round) end
$$;

-- ลบรายการส่ง: เจ้าของ (ยังไม่รับทราบ) หรือผู้ดูแล — คืนรหัสไฟล์ใน Drive
create or replace function public.pa_delete_submission(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v pa_submissions;
begin
  select * into v from pa_submissions where id = p_id for update;
  if v.id is null then raise exception 'ไม่พบรายการ' using errcode = 'P0002'; end if;
  if not pa_is_admin() and (v.staff_id <> my_staff_id() or v.status = 'acknowledged') then
    raise exception 'ลบได้เฉพาะรายการของตนเองที่ยังไม่ได้รับทราบ' using errcode = '42501';
  end if;
  delete from pa_submissions where id = p_id;
  return v.drive_file_id;
end $$;

-- ผู้ดูแล: รับทราบ / ส่งกลับแก้ไข / คืนเป็นรอตรวจ
create or replace function public.pa_review_submission(p_id uuid, p_status text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v pa_submissions;
begin
  if not pa_is_admin() then raise exception 'ทำได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  if p_status not in ('submitted', 'acknowledged', 'returned') then raise exception 'สถานะไม่ถูกต้อง' using errcode = '22023'; end if;
  if p_status = 'returned' and coalesce(trim(p_note), '') = '' then raise exception 'กรุณาระบุสิ่งที่ต้องแก้ไข' using errcode = '22023'; end if;
  update pa_submissions set status = p_status, review_note = nullif(left(trim(coalesce(p_note, '')), 1000), ''),
    reviewed_by = case when p_status = 'submitted' then null else my_staff_id() end,
    reviewed_at = case when p_status = 'submitted' then null else now() end
  where id = p_id returning * into v;
  if v.id is null then raise exception 'ไม่พบรายการ' using errcode = 'P0002'; end if;
  return v.staff_id;
end $$;

-- ---------------------------------------------------------------------
-- ประเมิน (แบบ PA2)
-- ---------------------------------------------------------------------
-- p = {workload_ok, items: {"1_1": 1–4 … 15 ข้อ}, method, quant, qual, strengths, improvements, comments}
create or replace function public.pa_save_score(p_year integer, p_staff uuid, p_slot smallint, p jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := my_staff_id(); v_admin boolean := pa_is_admin(); c pa_committees; v_items jsonb := '{}'; k text; v_lv int; v_p1 int := 0;
  v_m numeric; v_qn numeric; v_ql numeric; n int;
  v_ids text[] := array['1_1','1_2','1_3','1_4','1_5','1_6','1_7','1_8','2_1','2_2','2_3','2_4','3_1','3_2','3_3'];
begin
  select * into c from pa_committees where year = p_year and staff_id = p_staff and slot = p_slot;
  if c.year is null then raise exception 'ยังไม่ได้แต่งตั้งกรรมการคนที่ %', p_slot using errcode = '22023'; end if;
  if not v_admin and c.member_staff is distinct from v_me then
    raise exception 'บันทึกได้เฉพาะกรรมการคนที่ % ที่ได้รับแต่งตั้ง', p_slot using errcode = '42501';
  end if;
  if exists (select 1 from pa_results where year = p_year and staff_id = p_staff) then
    raise exception 'ยืนยันผลแล้ว แก้ไขคะแนนไม่ได้' using errcode = '22023';
  end if;
  if not exists (select 1 from pa_members where year = p_year and staff_id = p_staff and evaluate) then
    raise exception 'ผู้รับการประเมินนี้ไม่ได้ประเมินโดยคณะกรรมการของโรงเรียน' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'workload_ok') <> 'boolean' then raise exception 'กรุณาเลือกภาระงานตามที่ ก.ค.ศ. กำหนด' using errcode = '22023'; end if;
  foreach k in array v_ids loop
    v_lv := case when (p -> 'items' ->> k) ~ '^[1-4]$' then (p -> 'items' ->> k)::int end;
    if v_lv is null then raise exception 'ให้ระดับยังไม่ครบ (ข้อ %)', replace(k, '_', '.') using errcode = '22023'; end if;
    v_items := v_items || jsonb_build_object(k, v_lv); v_p1 := v_p1 + v_lv;
  end loop;
  begin
    v_m := round((p ->> 'method')::numeric, 2); v_qn := round((p ->> 'quant')::numeric, 2); v_ql := round((p ->> 'qual')::numeric, 2);
  exception when others then v_m := null; end;
  if v_m is null or v_qn is null or v_ql is null then raise exception 'กรุณากรอกคะแนนส่วนที่ 2 ให้ครบ' using errcode = '22023'; end if;
  if v_m not between 0 and 20 then raise exception 'วิธีดำเนินการ ต้องอยู่ระหว่าง 0–20' using errcode = '22023'; end if;
  if v_qn not between 0 and 10 or v_ql not between 0 and 10 then raise exception 'ผลลัพธ์เชิงปริมาณ/คุณภาพ ต้องอยู่ระหว่าง 0–10' using errcode = '22023'; end if;
  insert into pa_scores (year, staff_id, slot, evaluator_staff, evaluator_external, evaluator_name, workload_ok, items, part1,
    method, quant, qual, total, strengths, improvements, comments, legacy, entered_by, updated_at)
  values (p_year, p_staff, p_slot, c.member_staff, c.member_external, pa_member_name(c.member_staff, c.member_external),
    (p ->> 'workload_ok')::boolean, v_items, v_p1, v_m, v_qn, v_ql, v_p1 + v_m + v_qn + v_ql,
    left(nullif(trim(p ->> 'strengths'), ''), 2000), left(nullif(trim(p ->> 'improvements'), ''), 2000),
    left(nullif(trim(p ->> 'comments'), ''), 2000), false, v_me, now())
  on conflict (year, staff_id, slot) do update set evaluator_staff = excluded.evaluator_staff, evaluator_external = excluded.evaluator_external,
    evaluator_name = excluded.evaluator_name, workload_ok = excluded.workload_ok, items = excluded.items, part1 = excluded.part1,
    method = excluded.method, quant = excluded.quant, qual = excluded.qual, total = excluded.total, strengths = excluded.strengths,
    improvements = excluded.improvements, comments = excluded.comments, legacy = false, entered_by = excluded.entered_by, updated_at = now();
  select count(*) into n from pa_scores where year = p_year and staff_id = p_staff;
  return n;
end $$;

-- ผู้ดูแลลบคะแนน (เช่น ต้องเปลี่ยนกรรมการ)
create or replace function public.pa_delete_score(p_year integer, p_staff uuid, p_slot smallint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not pa_is_admin() then raise exception 'ทำได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  if exists (select 1 from pa_results where year = p_year and staff_id = p_staff) then
    raise exception 'ยืนยันผลแล้ว ลบคะแนนไม่ได้' using errcode = '22023';
  end if;
  delete from pa_scores where year = p_year and staff_id = p_staff and slot = p_slot;
end $$;

-- ยืนยันผล (ครบ 3 ท่าน) → คำนวณเฉลี่ย/ผ่านเกณฑ์ และล็อกคะแนน
create or replace function public.pa_confirm_result(p_year integer, p_staff uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_n int; v_avg numeric; v_min numeric; v_pass boolean;
begin
  if not pa_is_admin() then raise exception 'ยืนยันผลได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  select count(*), round(avg(total), 2), min(total) into v_n, v_avg, v_min from pa_scores where year = p_year and staff_id = p_staff;
  if v_n < 3 then raise exception 'กรรมการบันทึกคะแนนแล้ว % จาก 3 ท่าน', v_n using errcode = '22023'; end if;
  v_pass := v_min >= 70 and v_avg >= 70;
  insert into pa_results (year, staff_id, avg, passed, confirmed_by) values (p_year, p_staff, v_avg, v_pass, my_staff_id())
  on conflict (year, staff_id) do update set avg = excluded.avg, passed = excluded.passed, confirmed_at = now(),
    confirmed_by = excluded.confirmed_by, acknowledged_at = null;
  return v_pass;
end $$;

create or replace function public.pa_unconfirm_result(p_year integer, p_staff uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not pa_is_admin() then raise exception 'ทำได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  delete from pa_results where year = p_year and staff_id = p_staff;
end $$;

-- ครูรับทราบผล
create or replace function public.pa_acknowledge_result(p_year integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  update pa_results set acknowledged_at = now() where year = p_year and staff_id = my_staff_id() and acknowledged_at is null;
  if not found and not exists (select 1 from pa_results where year = p_year and staff_id = my_staff_id()) then
    raise exception 'ยังไม่มีผลการประเมินที่ยืนยันแล้ว' using errcode = '22023';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- แบบฟอร์มดาวน์โหลด
-- ---------------------------------------------------------------------
-- p = {title, description, external_url, sort} + ไฟล์จากเซิร์ฟเวอร์ (drive_file_id, file_name)
create or replace function public.pa_save_form_core(p_actor uuid, p jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v_id integer; v_url text := nullif(trim(p ->> 'external_url'), '');
begin
  if not exists (select 1 from pa_admin_ids() a where a = p_actor) then raise exception 'ทำได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  if length(trim(coalesce(p ->> 'title', ''))) = 0 then raise exception 'กรุณาระบุชื่อแบบฟอร์ม' using errcode = '22023'; end if;
  if v_url is not null and v_url !~* '^https://\S+$' then raise exception 'ลิงก์ต้องขึ้นต้นด้วย https://' using errcode = '22023'; end if;
  insert into pa_forms (title, description, drive_file_id, external_url, file_name, sort)
  values (left(trim(p ->> 'title'), 300), left(nullif(trim(p ->> 'description'), ''), 1000), nullif(p ->> 'drive_file_id', ''),
    left(v_url, 1000), left(nullif(p ->> 'file_name', ''), 250), coalesce(nullif(p ->> 'sort', '')::smallint, 0))
  returning id into v_id;
  return v_id;
exception when check_violation then raise exception 'กรุณาแนบไฟล์หรือลิงก์' using errcode = '22023';
end $$;

create or replace function public.pa_save_form(p jsonb) returns integer
language sql security definer set search_path = public as $$
  select pa_save_form_core(my_staff_id(), p - 'drive_file_id' - 'file_name')
$$;

create or replace function public.pa_delete_form(p_id integer) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if not pa_is_admin() then raise exception 'ทำได้เฉพาะผู้ดูแลระบบ วPA' using errcode = '42501'; end if;
  delete from pa_forms where id = p_id returning drive_file_id into v;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- นำเข้าจากระบบเดิม (ผู้ดูแลระบบ) — รันซ้ำได้
-- p = {settings: {year, is_open, pa1_mode, …} | null,
--      members: [{year, staff_id, learning_area}],
--      submissions: [{legacy_id, year, staff_id, round, title, learning_area, url, file_name, created_at, acknowledged}],
--      evaluations: [{year, staff_id, at, members: [{slot, staff_id | null, name, total}]}]}
-- ---------------------------------------------------------------------
create or replace function public.pa_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; m jsonb; v_sub int := 0; v_eval int := 0; v_mem int := 0; v_ext int; v_ms uuid; v_n int; v_avg numeric; v_min numeric;
begin
  if not has_role('admin') then raise exception 'นำเข้าได้เฉพาะผู้ดูแลระบบ' using errcode = '42501'; end if;
  if jsonb_typeof(p -> 'settings') = 'object' then
    insert into pa_settings (year, is_current, is_open, pa1_mode, pa1_start, pa1_end, pa2_mode, pa2_start, pa2_end, pa3_mode, pa3_start, pa3_end)
    select (s ->> 'year')::int, not exists (select 1 from pa_settings where is_current), coalesce((s ->> 'is_open')::boolean, true),
      coalesce(s ->> 'pa1_mode', 'open'), nullif(s ->> 'pa1_start', '')::date, nullif(s ->> 'pa1_end', '')::date,
      coalesce(s ->> 'pa2_mode', 'closed'), nullif(s ->> 'pa2_start', '')::date, nullif(s ->> 'pa2_end', '')::date,
      coalesce(s ->> 'pa3_mode', 'closed'), nullif(s ->> 'pa3_start', '')::date, nullif(s ->> 'pa3_end', '')::date
    from (select p -> 'settings' as s) x
    on conflict (year) do nothing;
  end if;

  for r in select * from jsonb_array_elements(coalesce(p -> 'members', '[]')) loop
    insert into pa_members (year, staff_id, evaluate, learning_area)
    select (r ->> 'year')::int, s.id, coalesce(s.position, '') not like 'รอง%', left(nullif(trim(r ->> 'learning_area'), ''), 200)
    from staff s where s.id = (r ->> 'staff_id')::uuid
    on conflict do nothing;
    if found then v_mem := v_mem + 1; end if;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p -> 'submissions', '[]')) loop
    if coalesce(r ->> 'legacy_id', '') = '' or nullif(r ->> 'staff_id', '') is null or coalesce(r ->> 'url', '') !~* '^https://' then continue; end if;
    insert into pa_members (year, staff_id, learning_area) values ((r ->> 'year')::int, (r ->> 'staff_id')::uuid, left(nullif(trim(r ->> 'learning_area'), ''), 200))
    on conflict do nothing;
    insert into pa_submissions (year, staff_id, round, title, learning_area, external_url, file_name, status, reviewed_at, legacy_id, created_at)
    values ((r ->> 'year')::int, (r ->> 'staff_id')::uuid, r ->> 'round', left(coalesce(nullif(trim(r ->> 'title'), ''), 'เอกสาร ' || (r ->> 'round')), 300),
      left(nullif(trim(r ->> 'learning_area'), ''), 200), left(r ->> 'url', 1000), left(nullif(r ->> 'file_name', ''), 250),
      case when coalesce((r ->> 'acknowledged')::boolean, true) then 'acknowledged' else 'submitted' end,
      case when coalesce((r ->> 'acknowledged')::boolean, true) then coalesce(nullif(r ->> 'created_at', '')::timestamptz, now()) end,
      left(r ->> 'legacy_id', 100), coalesce(nullif(r ->> 'created_at', '')::timestamptz, now()))
    on conflict (legacy_id) do update set year = excluded.year, staff_id = excluded.staff_id, round = excluded.round, title = excluded.title,
      learning_area = excluded.learning_area, external_url = excluded.external_url, file_name = excluded.file_name;
    v_sub := v_sub + 1;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p -> 'evaluations', '[]')) loop
    if nullif(r ->> 'staff_id', '') is null or exists (select 1 from pa_scores where year = (r ->> 'year')::int and staff_id = (r ->> 'staff_id')::uuid and not legacy) then
      continue;   -- มีคะแนนจริงในระบบใหม่แล้ว ไม่ทับ
    end if;
    insert into pa_members (year, staff_id) values ((r ->> 'year')::int, (r ->> 'staff_id')::uuid) on conflict do nothing;
    delete from pa_results where year = (r ->> 'year')::int and staff_id = (r ->> 'staff_id')::uuid;
    for m in select * from jsonb_array_elements(r -> 'members') loop
      v_ms := nullif(m ->> 'staff_id', '')::uuid; v_ext := null;
      if v_ms = (r ->> 'staff_id')::uuid then v_ms := null; end if;
      if v_ms is null then
        insert into pa_externals (name, position) values (trim(m ->> 'name'), 'กรรมการผู้ทรงคุณวุฒิ')
        on conflict (name) do update set name = excluded.name returning id into v_ext;
      end if;
      insert into pa_committees (year, staff_id, slot, member_staff, member_external, updated_at)
      values ((r ->> 'year')::int, (r ->> 'staff_id')::uuid, (m ->> 'slot')::smallint, v_ms, v_ext, now())
      on conflict (year, staff_id, slot) do update set member_staff = excluded.member_staff, member_external = excluded.member_external, updated_at = now();
      insert into pa_scores (year, staff_id, slot, evaluator_staff, evaluator_external, evaluator_name, total, legacy, created_at, updated_at)
      values ((r ->> 'year')::int, (r ->> 'staff_id')::uuid, (m ->> 'slot')::smallint, v_ms, v_ext, trim(m ->> 'name'),
        round((m ->> 'total')::numeric, 2), true, coalesce(nullif(r ->> 'at', '')::timestamptz, now()), now())
      on conflict (year, staff_id, slot) do update set evaluator_staff = excluded.evaluator_staff, evaluator_external = excluded.evaluator_external,
        evaluator_name = excluded.evaluator_name, total = excluded.total, legacy = true, updated_at = now();
    end loop;
    select count(*), round(avg(total), 2), min(total) into v_n, v_avg, v_min
    from pa_scores where year = (r ->> 'year')::int and staff_id = (r ->> 'staff_id')::uuid;
    if v_n = 3 then
      insert into pa_results (year, staff_id, avg, passed, confirmed_at, acknowledged_at, legacy)
      values ((r ->> 'year')::int, (r ->> 'staff_id')::uuid, v_avg, v_min >= 70 and v_avg >= 70,
        coalesce(nullif(r ->> 'at', '')::timestamptz, now()), coalesce(nullif(r ->> 'at', '')::timestamptz, now()), true);
    end if;
    v_eval := v_eval + 1;
  end loop;

  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'pa_submissions', 'import', 'import',
    format('นำเข้า วPA จากระบบเดิม: รายการส่ง %s ผลประเมิน %s', v_sub, v_eval));
  return jsonb_build_object('submissions', v_sub, 'evaluations', v_eval, 'members', v_mem);
end $$;

-- ---------------------------------------------------------------------
-- สิทธิ์ (RLS)
-- ---------------------------------------------------------------------
alter table public.pa_settings enable row level security;
alter table public.pa_members enable row level security;
alter table public.pa_externals enable row level security;
alter table public.pa_committees enable row level security;
alter table public.pa_submissions enable row level security;
alter table public.pa_scores enable row level security;
alter table public.pa_results enable row level security;
alter table public.pa_forms enable row level security;

-- กำหนดการ รายชื่อผู้ต้องส่ง ผู้ทรงคุณวุฒิ คณะกรรมการ แบบฟอร์ม: บุคลากรที่เข้าระบบเห็นได้
drop policy if exists pa_settings_read on public.pa_settings;
create policy pa_settings_read on public.pa_settings for select to authenticated using ((select public.my_staff_id()) is not null);
drop policy if exists pa_members_read on public.pa_members;
create policy pa_members_read on public.pa_members for select to authenticated using ((select public.my_staff_id()) is not null);
drop policy if exists pa_externals_read on public.pa_externals;
create policy pa_externals_read on public.pa_externals for select to authenticated using ((select public.my_staff_id()) is not null);
drop policy if exists pa_committees_read on public.pa_committees;
create policy pa_committees_read on public.pa_committees for select to authenticated using ((select public.my_staff_id()) is not null);
drop policy if exists pa_forms_read on public.pa_forms;
create policy pa_forms_read on public.pa_forms for select to authenticated using ((select public.my_staff_id()) is not null);
-- งานที่ส่ง: เจ้าของ ผู้ดูแล และกรรมการของผู้รับการประเมิน
drop policy if exists pa_submissions_read on public.pa_submissions;
create policy pa_submissions_read on public.pa_submissions for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.pa_is_admin()) or public.pa_is_committee(year, staff_id));
-- คะแนน: ผู้ดูแลเห็นทั้งหมด · กรรมการเห็นของตนเอง (และของคนอื่นหลังยืนยันผล) · ครูเห็นหลังยืนยันผล
drop policy if exists pa_scores_read on public.pa_scores;
create policy pa_scores_read on public.pa_scores for select to authenticated
  using ((select public.pa_is_admin()) or evaluator_staff = (select public.my_staff_id())
    or ((staff_id = (select public.my_staff_id()) or public.pa_is_committee(year, staff_id))
      and exists (select 1 from public.pa_results r where r.year = pa_scores.year and r.staff_id = pa_scores.staff_id)));
drop policy if exists pa_results_read on public.pa_results;
create policy pa_results_read on public.pa_results for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.pa_is_admin()) or public.pa_is_committee(year, staff_id));

grant select on public.pa_settings, public.pa_members, public.pa_externals, public.pa_committees, public.pa_submissions,
  public.pa_scores, public.pa_results, public.pa_forms to authenticated;
grant select, insert, update, delete on public.pa_settings, public.pa_members, public.pa_externals, public.pa_committees,
  public.pa_submissions, public.pa_scores, public.pa_results, public.pa_forms to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
-- บันทึกไฟล์ได้เฉพาะเซิร์ฟเวอร์ (หลังตรวจ metadata ใน Drive)
revoke execute on function public.pa_submit_core(uuid, jsonb) from authenticated;
grant execute on function public.pa_submit_core(uuid, jsonb) to service_role;
revoke execute on function public.pa_save_form_core(uuid, jsonb) from authenticated;
grant execute on function public.pa_save_form_core(uuid, jsonb) to service_role;
