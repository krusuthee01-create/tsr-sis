-- =====================================================================
-- ระบบแจ้งผลการเลื่อนเงินเดือนข้าราชการครู
-- รอบละ 1 ครั้ง (รอบ 1 = 1 เม.ย. · รอบ 2 = 1 ต.ค.) ของปีงบประมาณ
-- ผู้จัดทำ: ผู้อำนวยการ (saraban_role = director) และบทบาท "salary" (งานบุคคล)
--   ผู้ดูแลระบบทั่วไป (admin) ไม่เห็นตัวเลขเงินเดือน
-- ครูเห็นเฉพาะแถวของตนเอง และเฉพาะรอบที่ประกาศผลแล้ว
-- เขียนข้อมูลผ่านฟังก์ชันเท่านั้น · บันทึกประวัติเฉพาะ "ใครทำอะไรกี่แถว" ไม่บันทึกตัวเลข
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

alter table public.staff drop constraint if exists staff_roles_check;
alter table public.staff add constraint staff_roles_check
  check (roles <@ array['admin','executive','health','guidance','academic','achievement','salary']::text[]);

-- ฐานในการคำนวณและช่วงเงินเดือนแต่ละอันดับ (ก.ค.ศ.) — แก้ไขได้เมื่อมีประกาศใหม่
create table if not exists public.salary_bases (
  rank text primary key check (rank in ('ครูผู้ช่วย', 'คศ.1', 'คศ.2', 'คศ.3', 'คศ.4', 'คศ.5')),
  seq smallint not null,
  lower_min integer not null, lower_max integer not null, lower_base integer not null,
  upper_min integer not null, upper_max integer not null, upper_base integer not null,
  source text,
  updated_at timestamptz not null default now(),
  check (lower_min < lower_max and lower_max < upper_min and upper_min < upper_max),
  check (lower_base between lower_min and upper_max and upper_base between lower_min and upper_max)
);

insert into public.salary_bases (rank, seq, lower_min, lower_max, lower_base, upper_min, upper_max, upper_base, source) values
  ('ครูผู้ช่วย', 0, 15050, 19900, 17480, 19910, 24750, 22330, 'ก.ค.ศ. 8 ก.พ. 2562'),
  ('คศ.1', 1, 15440, 24880, 22780, 24890, 34310, 29600, 'ก.ค.ศ. 8 ก.พ. 2562'),
  ('คศ.2', 2, 16190, 30200, 30200, 30210, 41620, 35270, 'ก.ค.ศ. 8 ก.พ. 2562'),
  ('คศ.3', 3, 19860, 40270, 37200, 40280, 58390, 49330, 'ก.ค.ศ. 8 ก.พ. 2562'),
  ('คศ.4', 4, 24400, 50320, 50320, 50330, 69040, 59630, 'ก.ค.ศ. 8 ก.พ. 2562'),
  ('คศ.5', 5, 29980, 60830, 60830, 60840, 76800, 68560, 'ก.ค.ศ. 8 ก.พ. 2562')
on conflict (rank) do nothing;

create table if not exists public.salary_rounds (
  id uuid primary key default gen_random_uuid(),
  fiscal_year integer not null check (fiscal_year between 2500 and 2700),
  round smallint not null check (round in (1, 2)),
  effective_date date not null,
  order_no text check (order_no is null or length(order_no) <= 100),
  order_date date,
  note text check (note is null or length(note) <= 1000),
  pool_percent numeric(4,2) not null default 3 check (pool_percent between 0 and 10),
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  published_by uuid references public.staff(id),
  created_by uuid references public.staff(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (fiscal_year, round)
);

create table if not exists public.salary_results (
  round_id uuid not null references public.salary_rounds(id) on delete cascade,
  staff_id uuid not null references public.staff(id) on delete cascade,
  -- ข้อมูล ณ วันที่ประเมิน (ไม่เปลี่ยนตามทะเบียนครูภายหลัง)
  position text check (position is null or length(position) <= 100),
  academic_rank text check (academic_rank is null or length(academic_rank) <= 100),
  rank text references public.salary_bases(rank),
  old_salary numeric(10,2) not null check (old_salary > 0),
  base_salary numeric(10,2) check (base_salary is null or base_salary >= 0),
  percent numeric(5,2) not null check (percent between 0 and 10),
  inc_amount numeric(10,2) not null check (inc_amount >= 0),
  new_salary numeric(10,2) not null check (new_salary > 0),
  special_pay numeric(10,2) not null default 0 check (special_pay >= 0),  -- ค่าตอบแทนพิเศษ (เงินเดือนเต็มขั้น)
  result text not null check (result in ('ดีเด่น', 'ดีมาก', 'ดี', 'พอใช้', 'ต้องปรับปรุง')),
  score numeric(5,2) check (score is null or score between 0 and 100),
  note text check (note is null or length(note) <= 500),
  updated_by uuid references public.staff(id),
  updated_at timestamptz not null default now(),
  primary key (round_id, staff_id),
  check (new_salary + special_pay = old_salary + inc_amount)
);
create index if not exists salary_results_staff_idx on public.salary_results (staff_id);

create table if not exists public.salary_acks (
  round_id uuid not null references public.salary_rounds(id) on delete cascade,
  staff_id uuid not null references public.staff(id) on delete cascade,
  acknowledged_at timestamptz not null default now(),
  primary key (round_id, staff_id)
);
create index if not exists salary_acks_staff_idx on public.salary_acks (staff_id);

-- ---------------------------------------------------------------------
-- สิทธิ์
-- ---------------------------------------------------------------------
create or replace function public.can_manage_salary() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(saraban_role() = 'director', false) or has_any_role(array['salary'])
$$;

alter table public.salary_bases enable row level security;
alter table public.salary_rounds enable row level security;
alter table public.salary_results enable row level security;
alter table public.salary_acks enable row level security;

drop policy if exists salary_bases_read on public.salary_bases;
create policy salary_bases_read on public.salary_bases for select to authenticated using ((select public.is_staff()));

drop policy if exists salary_rounds_read on public.salary_rounds;
create policy salary_rounds_read on public.salary_rounds for select to authenticated
  using ((select public.can_manage_salary()) or (status = 'published' and (select public.is_staff())));

drop policy if exists salary_results_read on public.salary_results;
create policy salary_results_read on public.salary_results for select to authenticated
  using ((select public.can_manage_salary())
    or (staff_id = (select public.my_staff_id())
        and exists (select 1 from public.salary_rounds r where r.id = round_id and r.status = 'published')));

drop policy if exists salary_acks_read on public.salary_acks;
create policy salary_acks_read on public.salary_acks for select to authenticated
  using ((select public.can_manage_salary()) or staff_id = (select public.my_staff_id()));

-- อ่านได้ตาม RLS · เขียนผ่านฟังก์ชันเท่านั้น · ผู้ไม่เข้าสู่ระบบไม่มีสิทธิ์ใด ๆ
revoke all on public.salary_bases, public.salary_rounds, public.salary_results, public.salary_acks from anon, public;
revoke insert, update, delete, truncate on public.salary_bases, public.salary_rounds, public.salary_results, public.salary_acks from authenticated;
grant select on public.salary_bases, public.salary_rounds, public.salary_results, public.salary_acks to authenticated;

create or replace function public.salary_log(p_key text, p_action text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'salary', p_key, p_action, p_note)
$$;

create or replace function public.salary_require_manager() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_manage_salary() then
    raise exception 'จัดการผลการเลื่อนเงินเดือนได้เฉพาะผู้อำนวยการและงานบุคคล' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- รอบการเลื่อนเงินเดือน
-- ---------------------------------------------------------------------
create or replace function public.salary_save_round(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_year int := (p->>'fiscal_year')::int; v_round int := (p->>'round')::int;
begin
  perform salary_require_manager();
  if v_year is null or v_round not in (1, 2) then raise exception 'กรุณาระบุปีงบประมาณและรอบ' using errcode = '22023'; end if;
  if v_id is null then
    insert into salary_rounds (fiscal_year, round, effective_date, order_no, order_date, note, pool_percent, created_by)
    values (v_year, v_round,
      coalesce(nullif(p->>'effective_date', '')::date,
        case v_round when 1 then make_date(v_year - 543, 4, 1) else make_date(v_year - 543, 10, 1) end),
      nullif(trim(p->>'order_no'), ''), nullif(p->>'order_date', '')::date, nullif(trim(p->>'note'), ''),
      coalesce(nullif(p->>'pool_percent', '')::numeric, 3), my_staff_id())
    returning id into v_id;
    perform salary_log(v_id::text, 'insert', format('สร้างรอบเลื่อนเงินเดือน ปีงบประมาณ %s ครั้งที่ %s', v_year, v_round));
  else
    update salary_rounds set fiscal_year = v_year, round = v_round,
      effective_date = coalesce(nullif(p->>'effective_date', '')::date, effective_date),
      order_no = nullif(trim(p->>'order_no'), ''), order_date = nullif(p->>'order_date', '')::date,
      note = nullif(trim(p->>'note'), ''), pool_percent = coalesce(nullif(p->>'pool_percent', '')::numeric, pool_percent),
      updated_at = now()
    where id = v_id;
    if not found then raise exception 'ไม่พบรอบ' using errcode = 'P0002'; end if;
    perform salary_log(v_id::text, 'update', format('แก้ไขข้อมูลรอบ ปีงบประมาณ %s ครั้งที่ %s', v_year, v_round));
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'มีรอบปีงบประมาณ % ครั้งที่ % แล้ว', v_year, v_round using errcode = '23505';
end $$;

create or replace function public.salary_delete_round(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r salary_rounds;
begin
  perform salary_require_manager();
  select * into r from salary_rounds where id = p_id;
  if r.id is null then raise exception 'ไม่พบรอบ' using errcode = 'P0002'; end if;
  if r.status = 'published' then raise exception 'ยกเลิกการประกาศผลก่อนลบรอบ' using errcode = '22023'; end if;
  delete from salary_rounds where id = p_id;
  perform salary_log(p_id::text, 'delete', format('ลบรอบ ปีงบประมาณ %s ครั้งที่ %s', r.fiscal_year, r.round));
end $$;

create or replace function public.salary_publish(p_id uuid, p_publish boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare r salary_rounds; n int;
begin
  perform salary_require_manager();
  select * into r from salary_rounds where id = p_id for update;
  if r.id is null then raise exception 'ไม่พบรอบ' using errcode = 'P0002'; end if;
  select count(*) into n from salary_results where round_id = p_id;
  if p_publish and n = 0 then raise exception 'ยังไม่มีผลในรอบนี้' using errcode = '22023'; end if;
  update salary_rounds set status = case when p_publish then 'published' else 'draft' end,
    published_at = case when p_publish then now() end, published_by = case when p_publish then my_staff_id() end,
    updated_at = now()
  where id = p_id;
  perform salary_log(p_id::text, 'update', format('%s ปีงบประมาณ %s ครั้งที่ %s (%s คน)',
    case when p_publish then 'ประกาศผลเลื่อนเงินเดือน' else 'ยกเลิกการประกาศผล' end, r.fiscal_year, r.round, n));
  return n;
end $$;

-- ---------------------------------------------------------------------
-- บันทึกผลหลายแถว: [{staff_id, rank, old_salary, base_salary, percent, inc_amount, new_salary, special_pay, result, score, note}]
-- แถวที่ตัวเลขหรือระดับผลเปลี่ยนหลังประกาศแล้ว → ล้างการรับทราบ ให้ครูรับทราบใหม่
-- ---------------------------------------------------------------------
create or replace function public.salary_save_rows(p_round uuid, p_rows jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare v jsonb; n int := 0; s staff; old salary_results; v_status text; v_changed int := 0;
  v_old numeric; v_inc numeric; v_new numeric; v_sp numeric;
begin
  perform salary_require_manager();
  select status into v_status from salary_rounds where id = p_round for update;
  if v_status is null then raise exception 'ไม่พบรอบ' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = '22023'; end if;
  for v in select * from jsonb_array_elements(p_rows) loop
    select * into s from staff where id = (v->>'staff_id')::uuid;
    if s.id is null then raise exception 'ไม่พบบุคลากร' using errcode = 'P0002'; end if;
    v_old := (v->>'old_salary')::numeric; v_inc := (v->>'inc_amount')::numeric;
    v_new := (v->>'new_salary')::numeric; v_sp := coalesce(nullif(v->>'special_pay', '')::numeric, 0);
    if v_old is null or v_inc is null or v_new is null or v_new + v_sp <> v_old + v_inc then
      raise exception 'ตัวเลขของ % ไม่ถูกต้อง: เงินเดือนใหม่ + ค่าตอบแทนพิเศษ ต้องเท่ากับ เงินเดือนเดิม + เงินที่ได้เลื่อน', s.first_name using errcode = '22023';
    end if;
    select * into old from salary_results where round_id = p_round and staff_id = s.id;
    insert into salary_results as t (round_id, staff_id, position, academic_rank, rank, old_salary, base_salary, percent,
      inc_amount, new_salary, special_pay, result, score, note, updated_by, updated_at)
    values (p_round, s.id, coalesce(old.position, s.position), coalesce(old.academic_rank, s.academic_rank),
      nullif(v->>'rank', ''), v_old, nullif(v->>'base_salary', '')::numeric, (v->>'percent')::numeric,
      v_inc, v_new, v_sp, v->>'result', nullif(v->>'score', '')::numeric, nullif(trim(v->>'note'), ''), my_staff_id(), now())
    on conflict (round_id, staff_id) do update set rank = excluded.rank, old_salary = excluded.old_salary,
      base_salary = excluded.base_salary, percent = excluded.percent, inc_amount = excluded.inc_amount,
      new_salary = excluded.new_salary, special_pay = excluded.special_pay, result = excluded.result,
      score = excluded.score, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
    if old.staff_id is not null and v_status = 'published' and
       (old.old_salary, old.percent, old.inc_amount, old.new_salary, old.special_pay, old.result)
         is distinct from (v_old, (v->>'percent')::numeric, v_inc, v_new, v_sp, v->>'result') then
      delete from salary_acks where round_id = p_round and staff_id = s.id;
      v_changed := v_changed + 1;
    end if;
    n := n + 1;
  end loop;
  perform salary_log(p_round::text, 'update', format('บันทึกผลเลื่อนเงินเดือน %s คน%s', n,
    case when v_changed > 0 then format(' · แก้ผลที่ประกาศแล้ว %s คน (ต้องรับทราบใหม่)', v_changed) else '' end));
  return n;
end $$;

create or replace function public.salary_remove_row(p_round uuid, p_staff uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform salary_require_manager();
  if exists (select 1 from salary_rounds where id = p_round and status = 'published') then
    raise exception 'ยกเลิกการประกาศผลก่อนนำรายชื่อออก' using errcode = '22023';
  end if;
  delete from salary_results where round_id = p_round and staff_id = p_staff;
  perform salary_log(p_round::text, 'delete', 'นำรายชื่อออกจากรอบ 1 คน');
end $$;

create or replace function public.salary_save_bases(p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  perform salary_require_manager();
  for v in select * from jsonb_array_elements(p_rows) loop
    update salary_bases set lower_min = (v->>'lower_min')::int, lower_max = (v->>'lower_max')::int, lower_base = (v->>'lower_base')::int,
      upper_min = (v->>'upper_min')::int, upper_max = (v->>'upper_max')::int, upper_base = (v->>'upper_base')::int,
      source = nullif(trim(v->>'source'), ''), updated_at = now()
    where rank = v->>'rank';
  end loop;
  perform salary_log('bases', 'update', 'แก้ไขฐานในการคำนวณและช่วงเงินเดือน');
end $$;

-- ครูกดรับทราบผลของตนเอง
create or replace function public.salary_ack(p_round uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_me uuid := my_staff_id(); v_at timestamptz;
begin
  if v_me is null then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  if not exists (select 1 from salary_results x join salary_rounds r on r.id = x.round_id
                 where x.round_id = p_round and x.staff_id = v_me and r.status = 'published') then
    raise exception 'ไม่พบผลที่ประกาศแล้วของท่านในรอบนี้' using errcode = 'P0002';
  end if;
  insert into salary_acks (round_id, staff_id) values (p_round, v_me)
  on conflict (round_id, staff_id) do nothing;
  select acknowledged_at into v_at from salary_acks where round_id = p_round and staff_id = v_me;
  return v_at;
end $$;

-- ฟังก์ชันภายใน: เรียกตรงไม่ได้
revoke all on function public.salary_log(text, text, text), public.salary_require_manager() from public, anon, authenticated;
-- ฟังก์ชันที่ผู้ใช้เรียก (ตรวจสิทธิ์ภายใน) · ผู้ไม่เข้าสู่ระบบเรียกไม่ได้
revoke all on function public.can_manage_salary(), public.salary_save_round(jsonb), public.salary_delete_round(uuid),
  public.salary_publish(uuid, boolean), public.salary_save_rows(uuid, jsonb), public.salary_remove_row(uuid, uuid),
  public.salary_save_bases(jsonb), public.salary_ack(uuid) from public, anon;
grant execute on function public.can_manage_salary(), public.salary_save_round(jsonb), public.salary_delete_round(uuid),
  public.salary_publish(uuid, boolean), public.salary_save_rows(uuid, jsonb), public.salary_remove_row(uuid, uuid),
  public.salary_save_bases(jsonb), public.salary_ack(uuid) to authenticated;

-- แก้คำเตือนประสิทธิภาพ: นโยบาย staff_read เรียก auth.uid() ทุกแถว → ห่อด้วย select ให้คำนวณครั้งเดียว
do $$
declare v_qual text;
begin
  select qual into v_qual from pg_policies where schemaname = 'public' and tablename = 'staff' and policyname = 'staff_read';
  if v_qual is not null and v_qual ~ 'auth\.uid\(\)' and v_qual !~ 'SELECT auth\.uid\(\)' then
    execute format('alter policy staff_read on public.staff using (%s)',
      regexp_replace(v_qual, 'auth\.uid\(\)', '(select auth.uid())', 'g'));
  end if;
end $$;
