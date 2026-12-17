-- =====================================================================
-- ระบบประเมินการปฏิบัติงานครูอัตราจ้าง (ประกอบการต่อสัญญาจ้าง)
-- ครูประเมินตนเอง + หลักฐาน → กรรมการ ≤3 คนให้คะแนนแยกกัน → ผู้ดูแล/ผอ. ประกาศผลพร้อมข้อเสนอ → ครูรับทราบ
-- คะแนนข้อ = ระดับ (1–5) ÷ 5 × น้ำหนักข้อ · น้ำหนักรวม 100 · ระดับผล ≥90 ดีเยี่ยม ≥80 ดีมาก ≥70 ดี ≥60 พอใช้ <60 ควรปรับปรุง
-- อ่านผ่าน RLS · เขียนผ่านฟังก์ชันเท่านั้น · ไฟล์นี้รันซ้ำได้
-- =====================================================================

create table if not exists public.ct_form_template (
  id integer primary key check (id = 1),
  form jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.ct_rounds (
  id uuid primary key default gen_random_uuid(),
  year integer not null unique check (year between 2500 and 2700),
  title text not null check (length(trim(title)) between 1 and 200),
  start_date date not null,
  end_date date not null,
  self_due date,
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  form jsonb not null,
  created_by uuid references public.staff(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table if not exists public.ct_members (
  round_id uuid not null references public.ct_rounds(id) on delete cascade,
  staff_id uuid not null references public.staff(id) on delete cascade,
  self jsonb not null default '{}',                 -- {items:{key:1–5}, notes:{key:text}, summary}
  self_status text not null default 'draft' check (self_status in ('draft', 'submitted', 'returned')),
  submitted_at timestamptz,
  return_note text,
  updated_at timestamptz not null default now(),
  primary key (round_id, staff_id)
);

create table if not exists public.ct_files (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null,
  staff_id uuid not null,
  drive_file_id text not null unique check (drive_file_id ~ '^[A-Za-z0-9_-]{10,128}$'),
  file_name text not null check (length(file_name) between 1 and 200),
  size bigint,
  item_key text,
  created_at timestamptz not null default now(),
  foreign key (round_id, staff_id) references public.ct_members(round_id, staff_id) on delete cascade
);
create index if not exists ct_files_member_idx on public.ct_files (round_id, staff_id);

create table if not exists public.ct_committees (
  round_id uuid not null,
  staff_id uuid not null,
  slot smallint not null check (slot between 1 and 3),
  member_staff uuid not null references public.staff(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (round_id, staff_id, slot),
  unique (round_id, staff_id, member_staff),
  check (member_staff <> staff_id),
  foreign key (round_id, staff_id) references public.ct_members(round_id, staff_id) on delete cascade
);
create index if not exists ct_committees_member_idx on public.ct_committees (member_staff);

create table if not exists public.ct_scores (
  round_id uuid not null,
  staff_id uuid not null,
  slot smallint not null,
  evaluator_staff uuid not null references public.staff(id),
  items jsonb not null,
  total numeric(5, 2) not null check (total between 0 and 100),
  comment text check (comment is null or length(comment) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (round_id, staff_id, slot),
  foreign key (round_id, staff_id, slot) references public.ct_committees(round_id, staff_id, slot) on delete cascade
);

create table if not exists public.ct_results (
  round_id uuid not null,
  staff_id uuid not null,
  avg numeric(5, 2) not null,
  level text not null,
  recommendation text not null check (recommendation in ('renew', 'renew_develop', 'not_renew')),
  director_comment text check (director_comment is null or length(director_comment) <= 4000),
  published_at timestamptz not null default now(),
  published_by uuid references public.staff(id),
  acknowledged_at timestamptz,
  teacher_note text check (teacher_note is null or length(teacher_note) <= 2000),
  primary key (round_id, staff_id),
  foreign key (round_id, staff_id) references public.ct_members(round_id, staff_id) on delete cascade
);

-- แบบประเมินตั้งต้น (ผู้ดูแลแก้ได้) — 3 ด้าน 13 ข้อ รวม 100
insert into public.ct_form_template (id, form) values (1, '{"domains":[
  {"key":"d1","title":"ด้านการจัดการเรียนรู้","items":[
    {"key":"d1_1","title":"แผนการจัดการเรียนรู้","weight":8},
    {"key":"d1_2","title":"การจัดกิจกรรมการเรียนรู้","weight":8},
    {"key":"d1_3","title":"สื่อและแหล่งเรียนรู้","weight":8},
    {"key":"d1_4","title":"การวัดและประเมินผล","weight":8},
    {"key":"d1_5","title":"การดูแลช่วยเหลือผู้เรียน","weight":8}]},
  {"key":"d2","title":"ด้านงานที่ได้รับมอบหมาย","items":[
    {"key":"d2_1","title":"การปฏิบัติงานตามที่ได้รับมอบหมาย","weight":10},
    {"key":"d2_2","title":"ความรับผิดชอบและการส่งงานตรงเวลา","weight":10},
    {"key":"d2_3","title":"การทำงานร่วมกับผู้อื่น","weight":10}]},
  {"key":"d3","title":"ด้านคุณลักษณะและวินัย","items":[
    {"key":"d3_1","title":"การรักษาวินัยและระเบียบ","weight":6},
    {"key":"d3_2","title":"การมาปฏิบัติงานและการลา","weight":6},
    {"key":"d3_3","title":"การแต่งกายและบุคลิกภาพ","weight":6},
    {"key":"d3_4","title":"การพัฒนาตนเอง","weight":6},
    {"key":"d3_5","title":"จรรยาบรรณวิชาชีพ","weight":6}]}
]}') on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- ฟังก์ชันช่วย
-- ---------------------------------------------------------------------
create or replace function public.ct_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(is_director(), false) or has_any_role(array['admin', 'executive'])
$$;

create or replace function public.ct_require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not ct_is_admin() then
    raise exception 'ทำได้เฉพาะผู้บริหารหรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
end $$;

create or replace function public.ct_is_committee(p_round uuid, p_staff uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ct_committees where round_id = p_round and staff_id = p_staff and member_staff = my_staff_id())
$$;

create or replace function public.ct_involved() returns boolean
language sql stable security definer set search_path = public as $$
  select ct_is_admin()
      or exists (select 1 from ct_members m join ct_rounds r on r.id = m.round_id where m.staff_id = my_staff_id() and r.status <> 'draft')
      or exists (select 1 from ct_committees c join ct_rounds r on r.id = c.round_id where c.member_staff = my_staff_id() and r.status <> 'draft')
$$;

create or replace function public.ct_log(p_key text, p_action text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'contract_eval', p_key, p_action, p_note)
$$;

create or replace function public.ct_check_form(p jsonb) returns void
language plpgsql immutable set search_path = public as $$
declare
  d jsonb; i jsonb; keys text[] := '{}'; total numeric := 0; w numeric;
begin
  if p is null or jsonb_typeof(p->'domains') <> 'array' or jsonb_array_length(p->'domains') = 0 then
    raise exception 'แบบประเมินต้องมีอย่างน้อย 1 ด้าน' using errcode = '22023';
  end if;
  for d in select * from jsonb_array_elements(p->'domains') loop
    if coalesce(d->>'key', '') !~ '^[a-z0-9_]{1,40}$' or length(trim(coalesce(d->>'title', ''))) not between 1 and 200 then
      raise exception 'ชื่อหรือรหัสด้านไม่ถูกต้อง' using errcode = '22023';
    end if;
    if d->>'key' = any(keys) then raise exception 'รหัสซ้ำ: %', d->>'key' using errcode = '22023'; end if;
    keys := keys || (d->>'key');
    if jsonb_typeof(d->'items') <> 'array' or jsonb_array_length(d->'items') = 0 then
      raise exception 'ด้าน "%" ต้องมีอย่างน้อย 1 ข้อ', d->>'title' using errcode = '22023';
    end if;
    for i in select * from jsonb_array_elements(d->'items') loop
      if coalesce(i->>'key', '') !~ '^[a-z0-9_]{1,40}$' or length(trim(coalesce(i->>'title', ''))) not between 1 and 300 then
        raise exception 'ชื่อหรือรหัสข้อไม่ถูกต้อง' using errcode = '22023';
      end if;
      if i->>'key' = any(keys) then raise exception 'รหัสซ้ำ: %', i->>'key' using errcode = '22023'; end if;
      keys := keys || (i->>'key');
      w := case when jsonb_typeof(i->'weight') = 'number' then (i->>'weight')::numeric end;
      if w is null or w <= 0 or w > 100 then raise exception 'น้ำหนักข้อ "%" ไม่ถูกต้อง', i->>'title' using errcode = '22023'; end if;
      total := total + w;
    end loop;
  end loop;
  if total <> 100 then raise exception 'น้ำหนักรวมต้องเท่ากับ 100 (ตอนนี้ %)', total using errcode = '22023'; end if;
end $$;

create or replace function public.ct_item_keys(p_form jsonb) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(i->>'key'), '{}') from jsonb_array_elements(p_form->'domains') d, jsonb_array_elements(d->'items') i
$$;

-- ตรวจระดับรายข้อ: ทุกคีย์ต้องอยู่ในแบบ ค่าเป็นจำนวนเต็ม 1–5 · p_complete = ต้องครบทุกข้อ
create or replace function public.ct_check_levels(p_form jsonb, p_items jsonb, p_complete boolean) returns void
language plpgsql immutable set search_path = public as $$
declare k text; v jsonb; keys text[] := ct_item_keys(p_form);
begin
  if p_items is null or jsonb_typeof(p_items) <> 'object' then raise exception 'ข้อมูลคะแนนไม่ถูกต้อง' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p_items) loop
    if not (k = any(keys)) then raise exception 'ไม่มีข้อ % ในแบบประเมิน', k using errcode = '22023'; end if;
    if jsonb_typeof(v) <> 'number' or (v::text)::numeric not in (1, 2, 3, 4, 5) then
      raise exception 'ระดับต้องเป็น 1–5' using errcode = '22023';
    end if;
  end loop;
  if p_complete and exists (select 1 from unnest(keys) x where not p_items ? x) then
    raise exception 'ยังให้ระดับไม่ครบทุกข้อ' using errcode = '22023';
  end if;
end $$;

create or replace function public.ct_total(p_form jsonb, p_items jsonb) returns numeric
language sql immutable set search_path = public as $$
  select case when bool_and(p_items ? (i->>'key')) then round(sum((p_items->>(i->>'key'))::numeric / 5 * (i->>'weight')::numeric), 2) end
  from jsonb_array_elements(p_form->'domains') d, jsonb_array_elements(d->'items') i
$$;

create or replace function public.ct_level(p numeric) returns text
language sql immutable set search_path = public as $$
  select case when p >= 90 then 'ดีเยี่ยม' when p >= 80 then 'ดีมาก' when p >= 70 then 'ดี' when p >= 60 then 'พอใช้' else 'ควรปรับปรุง' end
$$;

-- ---------------------------------------------------------------------
-- ผู้ดูแล: แบบตั้งต้น รอบ รายชื่อ กรรมการ
-- ---------------------------------------------------------------------
create or replace function public.ct_save_template(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ct_require_admin();
  perform ct_check_form(p);
  insert into ct_form_template (id, form, updated_at) values (1, p, now())
  on conflict (id) do update set form = excluded.form, updated_at = now();
  perform ct_log('template', 'update', 'แก้แบบประเมินตั้งต้น');
end $$;

create or replace function public.ct_save_round(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_year integer := (p->>'year')::integer;
  v_title text := trim(coalesce(p->>'title', ''));
  v_start date := nullif(p->>'start_date', '')::date;
  v_end date := nullif(p->>'end_date', '')::date;
  v_due date := nullif(p->>'self_due', '')::date;
begin
  perform ct_require_admin();
  if v_year is null or v_year not between 2500 and 2700 then raise exception 'ปีการประเมินไม่ถูกต้อง' using errcode = '22023'; end if;
  if length(v_title) not between 1 and 200 then raise exception 'กรุณาระบุชื่อรอบ' using errcode = '22023'; end if;
  if v_start is null or v_end is null or v_end < v_start then raise exception 'ช่วงวันที่ไม่ถูกต้อง' using errcode = '22023'; end if;
  if exists (select 1 from ct_rounds where year = v_year and id is distinct from v_id) then
    raise exception 'มีรอบการประเมินของปี % แล้ว', v_year using errcode = '22023';
  end if;
  if v_id is null then
    insert into ct_rounds (year, title, start_date, end_date, self_due, form, created_by)
    values (v_year, v_title, v_start, v_end, v_due, (select form from ct_form_template where id = 1), my_staff_id())
    returning id into v_id;
    perform ct_log(v_id::text, 'insert', 'สร้างรอบ ' || v_title);
  else
    update ct_rounds set year = v_year, title = v_title, start_date = v_start, end_date = v_end, self_due = v_due, updated_at = now()
     where id = v_id;
    if not found then raise exception 'ไม่พบรอบการประเมิน' using errcode = '22023'; end if;
    perform ct_log(v_id::text, 'update', 'แก้รอบ ' || v_title);
  end if;
  return v_id;
end $$;

create or replace function public.ct_set_round_status(p_round uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ct_require_admin();
  if p_status not in ('draft', 'open', 'closed') then raise exception 'สถานะไม่ถูกต้อง' using errcode = '22023'; end if;
  update ct_rounds set status = p_status, updated_at = now() where id = p_round;
  if not found then raise exception 'ไม่พบรอบการประเมิน' using errcode = '22023'; end if;
  perform ct_log(p_round::text, 'status', p_status);
end $$;

create or replace function public.ct_save_form(p_round uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ct_require_admin();
  perform ct_check_form(p);
  if exists (select 1 from ct_scores where round_id = p_round) then
    raise exception 'กรรมการให้คะแนนแล้ว แก้แบบประเมินของรอบนี้ไม่ได้' using errcode = '55000';
  end if;
  update ct_rounds set form = p, updated_at = now() where id = p_round;
  if not found then raise exception 'ไม่พบรอบการประเมิน' using errcode = '22023'; end if;
  perform ct_log(p_round::text, 'form', 'แก้แบบประเมินของรอบ');
end $$;

create or replace function public.ct_seed_members(p_round uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform ct_require_admin();
  if not exists (select 1 from ct_rounds where id = p_round) then raise exception 'ไม่พบรอบการประเมิน' using errcode = '22023'; end if;
  insert into ct_members (round_id, staff_id)
  select p_round, id from staff where active and approved and position in ('ครูอัตราจ้าง', 'ครูพี่เลี้ยงเด็กพิการ')
  on conflict do nothing;
  get diagnostics n = row_count;
  perform ct_log(p_round::text, 'members', 'เติมรายชื่อ ' || n || ' คน');
  return n;
end $$;

create or replace function public.ct_set_members(p_round uuid, p_staff uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ct_require_admin();
  if not exists (select 1 from ct_rounds where id = p_round) then raise exception 'ไม่พบรอบการประเมิน' using errcode = '22023'; end if;
  if exists (select 1 from ct_scores s where s.round_id = p_round and not (s.staff_id = any(coalesce(p_staff, '{}')))) then
    raise exception 'ลบรายชื่อที่กรรมการให้คะแนนแล้วไม่ได้' using errcode = '55000';
  end if;
  delete from ct_members where round_id = p_round and not (staff_id = any(coalesce(p_staff, '{}')));
  insert into ct_members (round_id, staff_id)
  select p_round, s.id from staff s where s.id = any(coalesce(p_staff, '{}')) and s.active
  on conflict do nothing;
  perform ct_log(p_round::text, 'members', 'กำหนดรายชื่อ ' || coalesce(cardinality(p_staff), 0) || ' คน');
end $$;

create or replace function public.ct_save_committee(p_round uuid, p_staff uuid, p_members uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare v_list uuid[] := coalesce(p_members, '{}'); i integer; v_old uuid;
begin
  perform ct_require_admin();
  if not exists (select 1 from ct_members where round_id = p_round and staff_id = p_staff) then
    raise exception 'ไม่พบผู้รับการประเมินในรอบนี้' using errcode = '22023';
  end if;
  if exists (select 1 from ct_results where round_id = p_round and staff_id = p_staff) then
    raise exception 'ประกาศผลแล้ว ยกเลิกประกาศก่อนเปลี่ยนกรรมการ' using errcode = '55000';
  end if;
  if cardinality(v_list) > 3 then raise exception 'กรรมการได้ไม่เกิน 3 คน' using errcode = '22023'; end if;
  if array_position(v_list, null) is not null or p_staff = any(v_list)
     or (select count(distinct x) from unnest(v_list) x) <> cardinality(v_list) then
    raise exception 'รายชื่อกรรมการไม่ถูกต้อง (ซ้ำ หรือเป็นผู้รับการประเมินเอง)' using errcode = '22023';
  end if;
  if (select count(*) from staff where id = any(v_list) and active) <> cardinality(v_list) then
    raise exception 'ไม่พบกรรมการบางคน' using errcode = '22023';
  end if;
  for i in 1..3 loop
    select member_staff into v_old from ct_committees where round_id = p_round and staff_id = p_staff and slot = i;
    if v_old is distinct from (case when i <= cardinality(v_list) then v_list[i] end) then
      delete from ct_committees where round_id = p_round and staff_id = p_staff and slot = i;  -- คะแนนของคนเดิมหายตาม
    end if;
  end loop;
  -- ย้ายตำแหน่งได้โดยไม่ชน unique: ลบก่อนแล้วเพิ่ม
  for i in 1..cardinality(v_list) loop
    insert into ct_committees (round_id, staff_id, slot, member_staff) values (p_round, p_staff, i, v_list[i])
    on conflict (round_id, staff_id, slot) do nothing;
  end loop;
  perform ct_log(p_round::text || ':' || p_staff::text, 'committee', 'กรรมการ ' || cardinality(v_list) || ' คน');
end $$;

-- ---------------------------------------------------------------------
-- ครู: ประเมินตนเอง ไฟล์ รับทราบ
-- ---------------------------------------------------------------------
create or replace function public.ct_save_self(p_round uuid, p jsonb, p_submit boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := my_staff_id(); v_form jsonb; v_status text; v_round_status text;
  v_items jsonb := coalesce(p->'items', '{}'); v_notes jsonb := coalesce(p->'notes', '{}'); v_summary text := left(coalesce(p->>'summary', ''), 4000);
  k text; v jsonb;
begin
  select m.self_status, r.status, r.form into v_status, v_round_status, v_form
    from ct_members m join ct_rounds r on r.id = m.round_id where m.round_id = p_round and m.staff_id = v_me;
  if not found then raise exception 'ท่านไม่อยู่ในรายชื่อผู้รับการประเมินของรอบนี้' using errcode = '42501'; end if;
  if v_round_status <> 'open' then raise exception 'รอบนี้ยังไม่เปิดหรือปิดรับการประเมินตนเองแล้ว' using errcode = '55000'; end if;
  if v_status = 'submitted' then raise exception 'ส่งการประเมินตนเองแล้ว แก้ไขไม่ได้' using errcode = '55000'; end if;
  perform ct_check_levels(v_form, v_items, coalesce(p_submit, false));
  if jsonb_typeof(v_notes) <> 'object' then raise exception 'ข้อมูลไม่ถูกต้อง' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(v_notes) loop
    if not (k = any(ct_item_keys(v_form))) or jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 2000 then
      raise exception 'คำอธิบายไม่ถูกต้อง' using errcode = '22023';
    end if;
  end loop;
  update ct_members set
    self = jsonb_build_object('items', v_items, 'notes', v_notes, 'summary', v_summary),
    self_status = case when p_submit then 'submitted' else self_status end,
    submitted_at = case when p_submit then now() else submitted_at end,
    updated_at = now()
  where round_id = p_round and staff_id = v_me;
  if p_submit then perform ct_log(p_round::text || ':' || v_me::text, 'submit', 'ส่งการประเมินตนเอง'); end if;
end $$;

create or replace function public.ct_return_self(p_round uuid, p_staff uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  perform ct_require_admin();
  if exists (select 1 from ct_results where round_id = p_round and staff_id = p_staff) then
    raise exception 'ประกาศผลแล้ว ส่งคืนไม่ได้' using errcode = '55000';
  end if;
  update ct_members set self_status = 'returned', return_note = left(nullif(trim(coalesce(p_note, '')), ''), 2000), updated_at = now()
   where round_id = p_round and staff_id = p_staff and self_status = 'submitted';
  if not found then raise exception 'ยังไม่ได้ส่งการประเมินตนเอง' using errcode = '55000'; end if;
  perform ct_log(p_round::text || ':' || p_staff::text, 'return', p_note);
  return p_staff;
end $$;

-- เรียกได้เฉพาะเซิร์ฟเวอร์ (service_role) หลังตรวจไฟล์ใน Drive แล้ว
create or replace function public.ct_add_file_core(p_actor uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_round uuid := (p->>'round')::uuid; v_id uuid; v_form jsonb;
begin
  select r.form into v_form from ct_members m join ct_rounds r on r.id = m.round_id
   where m.round_id = v_round and m.staff_id = p_actor and r.status = 'open' and m.self_status <> 'submitted';
  if not found then raise exception 'แนบไฟล์ได้เฉพาะระหว่างประเมินตนเอง' using errcode = '55000'; end if;
  if nullif(p->>'item_key', '') is not null and not ((p->>'item_key') = any(ct_item_keys(v_form))) then
    raise exception 'ไม่มีข้อนี้ในแบบประเมิน' using errcode = '22023';
  end if;
  insert into ct_files (round_id, staff_id, drive_file_id, file_name, size, item_key)
  values (v_round, p_actor, p->>'drive_file_id', left(p->>'file_name', 200), (p->>'size')::bigint, nullif(p->>'item_key', ''))
  returning id into v_id;
  return v_id;
end $$;

-- คืนรหัสไฟล์ใน Drive ให้เซิร์ฟเวอร์ย้ายลงถังขยะ
create or replace function public.ct_delete_file(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_drive text;
begin
  delete from ct_files f using ct_members m, ct_rounds r
   where f.id = p_id and m.round_id = f.round_id and m.staff_id = f.staff_id and r.id = f.round_id
     and ((f.staff_id = my_staff_id() and r.status = 'open' and m.self_status <> 'submitted') or ct_is_admin())
  returning f.drive_file_id into v_drive;
  if v_drive is null then raise exception 'ลบไฟล์นี้ไม่ได้' using errcode = '42501'; end if;
  return v_drive;
end $$;

create or replace function public.ct_acknowledge(p_round uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update ct_results set acknowledged_at = now(), teacher_note = left(nullif(trim(coalesce(p_note, '')), ''), 2000)
   where round_id = p_round and staff_id = my_staff_id();
  if not found then raise exception 'ยังไม่ประกาศผลการประเมิน' using errcode = '55000'; end if;
  perform ct_log(p_round::text || ':' || my_staff_id()::text, 'acknowledge', 'รับทราบผล');
end $$;

-- ---------------------------------------------------------------------
-- กรรมการ: ให้คะแนน · ผู้ดูแล: ประกาศผล
-- ---------------------------------------------------------------------
create or replace function public.ct_save_score(p_round uuid, p_staff uuid, p_items jsonb, p_comment text) returns numeric
language plpgsql security definer set search_path = public as $$
declare v_slot smallint; v_form jsonb; v_status text; v_total numeric;
begin
  select c.slot into v_slot from ct_committees c where c.round_id = p_round and c.staff_id = p_staff and c.member_staff = my_staff_id();
  if v_slot is null then raise exception 'ท่านไม่ได้เป็นกรรมการของผู้รับการประเมินท่านนี้' using errcode = '42501'; end if;
  select form, status into v_form, v_status from ct_rounds where id = p_round;
  if v_status = 'draft' then raise exception 'รอบนี้ยังไม่เปิด' using errcode = '55000'; end if;
  if exists (select 1 from ct_results where round_id = p_round and staff_id = p_staff) then
    raise exception 'ประกาศผลแล้ว แก้คะแนนไม่ได้' using errcode = '55000';
  end if;
  perform ct_check_levels(v_form, p_items, true);
  v_total := ct_total(v_form, p_items);
  insert into ct_scores (round_id, staff_id, slot, evaluator_staff, items, total, comment)
  values (p_round, p_staff, v_slot, my_staff_id(), p_items, v_total, left(nullif(trim(coalesce(p_comment, '')), ''), 4000))
  on conflict (round_id, staff_id, slot) do update
    set items = excluded.items, total = excluded.total, comment = excluded.comment, evaluator_staff = excluded.evaluator_staff, updated_at = now();
  perform ct_log(p_round::text || ':' || p_staff::text, 'score', 'กรรมการคนที่ ' || v_slot || ' = ' || v_total);
  return v_total;
end $$;

create or replace function public.ct_publish(p_round uuid, p_staff uuid, p_recommendation text, p_comment text) returns void
language plpgsql security definer set search_path = public as $$
declare v_n integer; v_scored integer; v_avg numeric;
begin
  perform ct_require_admin();
  if p_recommendation not in ('renew', 'renew_develop', 'not_renew') then raise exception 'ข้อเสนอไม่ถูกต้อง' using errcode = '22023'; end if;
  select count(*), count(s.slot), round(avg(s.total), 2) into v_n, v_scored, v_avg
    from ct_committees c left join ct_scores s using (round_id, staff_id, slot)
   where c.round_id = p_round and c.staff_id = p_staff;
  if v_n = 0 then raise exception 'ยังไม่ได้แต่งตั้งกรรมการ' using errcode = '55000'; end if;
  if v_scored < v_n then raise exception 'กรรมการยังให้คะแนนไม่ครบ (% จาก % คน)', v_scored, v_n using errcode = '55000'; end if;
  insert into ct_results (round_id, staff_id, avg, level, recommendation, director_comment, published_by)
  values (p_round, p_staff, v_avg, ct_level(v_avg), p_recommendation, left(nullif(trim(coalesce(p_comment, '')), ''), 4000), my_staff_id())
  on conflict (round_id, staff_id) do update
    set avg = excluded.avg, level = excluded.level, recommendation = excluded.recommendation, director_comment = excluded.director_comment,
        published_at = now(), published_by = excluded.published_by, acknowledged_at = null, teacher_note = null;
  perform ct_log(p_round::text || ':' || p_staff::text, 'publish', v_avg || ' ' || ct_level(v_avg) || ' ' || p_recommendation);
end $$;

create or replace function public.ct_unpublish(p_round uuid, p_staff uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ct_require_admin();
  delete from ct_results where round_id = p_round and staff_id = p_staff;
  if not found then raise exception 'ยังไม่ได้ประกาศผล' using errcode = '55000'; end if;
  perform ct_log(p_round::text || ':' || p_staff::text, 'unpublish', 'ยกเลิกประกาศผล');
end $$;

-- หลักฐานจากระบบในช่วงวันของรอบ
create or replace function public.ct_evidence(p_round uuid, p_staff uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d1 date; d2 date;
begin
  if not (p_staff = my_staff_id() or ct_is_admin() or ct_is_committee(p_round, p_staff)) then
    raise exception 'ไม่มีสิทธิ์ดูหลักฐานของบุคลากรท่านนี้' using errcode = '42501';
  end if;
  select start_date, end_date into d1, d2 from ct_rounds where id = p_round;
  if d1 is null then raise exception 'ไม่พบรอบการประเมิน' using errcode = '22023'; end if;
  return jsonb_build_object(
    'plans', (select jsonb_build_object('submitted', count(*), 'approved', count(*) filter (where status = 'approved'),
                                        'returned', count(*) filter (where status = 'returned'))
                from work_submissions where staff_id = p_staff and kind in ('lesson_plan', 'post_teaching')
                 and submitted_at is not null and submitted_at::date between d1 and d2),
    'training_hours', (select coalesce(sum(hours), 0) from work_submissions
                        where staff_id = p_staff and kind = 'training' and status = 'approved' and start_date between d1 and d2),
    'plc_hours', (select coalesce(sum(r.hours), 0) from plc_records r join plc_members m on m.plc_id = r.id
                   where m.staff_id = p_staff and r.status <> 'draft' and r.act_date between d1 and d2),
    'achievements', (select count(distinct a.id) from achievements a join achievement_people ap on ap.achievement_id = a.id
                      where ap.staff_id = p_staff and a.status = 'verified' and a.award_date between d1 and d2),
    'supervision', (select coalesce(jsonb_agg(jsonb_build_object('date', b.obs_date,
                      'percent', case when e.max_score > 0 then round(e.raw_score * 100.0 / e.max_score) end) order by b.obs_date), '[]')
                     from supervision_bookings b join supervision_evaluations e on e.booking_id = b.id
                    where b.staff_id = p_staff and e.status = 'published' and b.obs_date between d1 and d2),
    'worklogs', (select count(*) from work_logs where staff_id = p_staff and log_date between d1 and d2)
  );
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.ct_form_template enable row level security;
alter table public.ct_rounds enable row level security;
alter table public.ct_members enable row level security;
alter table public.ct_files enable row level security;
alter table public.ct_committees enable row level security;
alter table public.ct_scores enable row level security;
alter table public.ct_results enable row level security;

drop policy if exists ct_template_read on public.ct_form_template;
create policy ct_template_read on public.ct_form_template for select to authenticated using ((select public.my_staff_id()) is not null);
drop policy if exists ct_rounds_read on public.ct_rounds;
create policy ct_rounds_read on public.ct_rounds for select to authenticated using ((select public.my_staff_id()) is not null);
drop policy if exists ct_members_read on public.ct_members;
create policy ct_members_read on public.ct_members for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.ct_is_admin()) or public.ct_is_committee(round_id, staff_id));
drop policy if exists ct_files_read on public.ct_files;
create policy ct_files_read on public.ct_files for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.ct_is_admin()) or public.ct_is_committee(round_id, staff_id));
drop policy if exists ct_committees_read on public.ct_committees;
create policy ct_committees_read on public.ct_committees for select to authenticated
  using (staff_id = (select public.my_staff_id()) or member_staff = (select public.my_staff_id()) or (select public.ct_is_admin()));
drop policy if exists ct_scores_read on public.ct_scores;
create policy ct_scores_read on public.ct_scores for select to authenticated
  using ((select public.ct_is_admin()) or evaluator_staff = (select public.my_staff_id()));
drop policy if exists ct_results_read on public.ct_results;
create policy ct_results_read on public.ct_results for select to authenticated
  using (staff_id = (select public.my_staff_id()) or (select public.ct_is_admin()) or public.ct_is_committee(round_id, staff_id));

revoke all on public.ct_form_template, public.ct_rounds, public.ct_members, public.ct_files, public.ct_committees,
  public.ct_scores, public.ct_results from anon, public;
grant select on public.ct_form_template, public.ct_rounds, public.ct_members, public.ct_files, public.ct_committees,
  public.ct_scores, public.ct_results to authenticated;
grant select, insert, update, delete on public.ct_form_template, public.ct_rounds, public.ct_members, public.ct_files,
  public.ct_committees, public.ct_scores, public.ct_results to service_role;

-- สิทธิ์เรียกฟังก์ชัน: เฉพาะฟังก์ชัน ct_* (ไม่แตะสิทธิ์ของระบบอื่น)
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'ct\_%' loop
    execute format('revoke execute on function %s from public, anon', f);
    if f::text like 'ct_log(%' then
      execute format('revoke execute on function %s from authenticated', f);
    elsif f::text like 'ct_add_file_core(%' then
      execute format('revoke execute on function %s from authenticated', f);
      execute format('grant execute on function %s to service_role', f);
    else
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
