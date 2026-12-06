-- =====================================================================
-- ระยะที่ 3 ย้ายจาก GAS: คลังวิจัยในชั้นเรียน + แบบขอดาวน์โหลดไฟล์วิจัย
-- งานวิจัยใช้ตาราง work_submissions เดิม (kind = 'research') — ครูส่ง → ผอ. ตรวจ → อนุมัติแล้วขึ้นคลังวิจัยสาธารณะ
-- หน้าคลังสาธารณะ (/research) เห็นเฉพาะข้อมูลงานและบทคัดย่อ — ไม่เห็นไฟล์
-- ผู้ต้องการไฟล์กรอกแบบขอดาวน์โหลด → ผอ./ผู้ดูแลระบบอนุมัติ → ผู้ขอเปิดลิงก์ติดตามคำขอเพื่อดาวน์โหลด (7 วัน ไม่เกิน 5 ครั้ง)
-- ไฟล์ที่ดาวน์โหลดประทับลายน้ำเลขอ้างอิงคำขอ (ไม่พิมพ์ข้อมูลส่วนบุคคลของผู้ขอลงไฟล์)
-- ข้อมูลผู้ขอ (PDPA): เก็บเท่าที่จำเป็น เห็นเฉพาะ ผอ./ผู้ดูแลระบบ ลบอัตโนมัติเมื่อครบ 1 ปี
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

alter table public.work_submissions drop constraint if exists work_submissions_kind_check;
alter table public.work_submissions add constraint work_submissions_kind_check
  check (kind in ('lesson_plan', 'post_teaching', 'teaching_media', 'research'));
alter table public.work_submissions add column if not exists abstract text;
alter table public.work_submissions add column if not exists tags text;
alter table public.work_submissions add column if not exists downloads integer not null default 0;
alter table public.work_submissions drop constraint if exists work_submissions_abstract_check;
alter table public.work_submissions add constraint work_submissions_abstract_check
  check ((abstract is null or length(abstract) <= 6000) and (tags is null or length(tags) <= 300));
create index if not exists work_submissions_research_idx on public.work_submissions (kind, status) where kind = 'research';

-- ผู้อนุมัติคำขอดาวน์โหลดวิจัย: ผอ. และผู้ดูแลระบบ
create or replace function public.can_approve_research() returns boolean
language sql stable security definer set search_path = public as $$
  select is_director() or has_any_role(array['admin'])
$$;

-- ---------------------------------------------------------------------
-- ครูสร้าง/แก้ไขรายละเอียดงาน (เพิ่ม: ประเภท/บทคัดย่อ/คำค้นของงานวิจัย)
-- ---------------------------------------------------------------------
create or replace function public.work_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_me uuid := my_staff_id(); v_id uuid := p_id; v_sub work_submissions; v_url text; v_name text; v_kind text;
begin
  if v_me is null then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  if coalesce(trim(p ->> 'title'), '') = '' then raise exception 'กรุณาระบุชื่องาน' using errcode = '22023'; end if;
  v_url := nullif(trim(coalesce(p ->> 'media_url', '')), '');
  if v_url is not null and v_url !~ '^https?://' then raise exception 'ลิงก์สื่อต้องขึ้นต้นด้วย https://' using errcode = '22023'; end if;
  if v_id is null then
    v_kind := p ->> 'kind';
    insert into work_submissions (kind, staff_id, year, term, learning_area, subject_code, title, grade_label, note, media_type, media_url, abstract, tags)
    values (v_kind, v_me, (p ->> 'year')::int, (p ->> 'term')::smallint, nullif(trim(p ->> 'learning_area'), ''),
      nullif(trim(p ->> 'subject_code'), ''), trim(p ->> 'title'), nullif(trim(p ->> 'grade_label'), ''), nullif(trim(p ->> 'note'), ''),
      case when v_kind in ('teaching_media', 'research') then nullif(trim(p ->> 'media_type'), '') end,
      case when v_kind = 'teaching_media' then v_url end,
      case when v_kind = 'research' then left(nullif(trim(p ->> 'abstract'), ''), 6000) end,
      case when v_kind = 'research' then left(nullif(trim(p ->> 'tags'), ''), 300) end)
    returning id into v_id;
  else
    select * into v_sub from work_submissions where id = v_id for update;
    if v_sub.id is null or v_sub.staff_id <> v_me then raise exception 'แก้ไขได้เฉพาะงานของตนเอง' using errcode = '42501'; end if;
    if v_sub.status = 'approved' then raise exception 'งานนี้อนุมัติแล้ว แก้ไขไม่ได้' using errcode = '22023'; end if;
    update work_submissions set learning_area = nullif(trim(p ->> 'learning_area'), ''), subject_code = nullif(trim(p ->> 'subject_code'), ''),
      title = trim(p ->> 'title'), grade_label = nullif(trim(p ->> 'grade_label'), ''), note = nullif(trim(p ->> 'note'), ''),
      year = coalesce((p ->> 'year')::int, year), term = coalesce((p ->> 'term')::smallint, term),
      media_type = case when kind in ('teaching_media', 'research') then nullif(trim(p ->> 'media_type'), '') end,
      media_url = case when kind = 'teaching_media' then v_url else media_url end,
      abstract = case when kind = 'research' then left(nullif(trim(p ->> 'abstract'), ''), 6000) end,
      tags = case when kind = 'research' then left(nullif(trim(p ->> 'tags'), ''), 300) end,
      updated_at = now()
    where id = v_id;
  end if;
  -- สื่อแบบลิงก์: ร่าง/ส่งคืนแก้ไข → รอตรวจ
  select * into v_sub from work_submissions where id = v_id;
  if v_sub.kind = 'teaching_media' and v_sub.status <> 'draft' and v_sub.media_url is null
     and not exists (select 1 from work_files where submission_id = v_id) then
    raise exception 'กรุณาใส่ลิงก์สื่อ หรือแนบไฟล์สื่อ' using errcode = '22023';
  end if;
  if v_sub.kind = 'teaching_media' and v_sub.media_url is not null and v_sub.status in ('draft', 'returned') then
    update work_submissions set status = 'pending', submitted_at = case when v_sub.status = 'draft' then now() else submitted_at end, updated_at = now()
    where id = v_id;
    select coalesce(prefix, '') || first_name || ' ' || last_name into v_name from staff where id = v_me;
    insert into work_events (submission_id, owner_id, actor_id, actor_name, action, note)
    values (v_id, v_me, v_me, v_name, case when v_sub.status = 'draft' then 'submit' else 'resubmit' end, left(v_sub.media_url, 300));
  end if;
  return v_id;
end $$;
revoke execute on function public.work_save(uuid, jsonb) from public, anon;
grant execute on function public.work_save(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- คลังวิจัยสาธารณะ: เฉพาะงานที่ ผอ. อนุมัติแล้ว · ไม่มีลิงก์/ไฟล์
-- ---------------------------------------------------------------------
create or replace function public.research_library()
returns table (id uuid, title text, learning_area text, grade_label text, research_type text, abstract text, tags text,
  author text, views integer, downloads integer, published date, year integer, term smallint)
language sql stable security definer set search_path = public as $$
  select w.id, w.title, w.learning_area, w.grade_label, w.media_type, w.abstract, w.tags,
    coalesce(s.prefix, '') || s.first_name || ' ' || s.last_name, w.views, w.downloads,
    (coalesce(w.submitted_at, w.created_at) at time zone 'Asia/Bangkok')::date, w.year, w.term
  from work_submissions w join staff s on s.id = w.staff_id
  where w.kind = 'research' and w.status = 'approved'
  order by coalesce(w.submitted_at, w.created_at) desc
$$;

-- เปิดดูรายละเอียดงานวิจัย (นับยอดชม)
create or replace function public.research_hit(p_id uuid) returns integer
language sql volatile security definer set search_path = public as $$
  update work_submissions set views = views + 1
  where id = p_id and kind = 'research' and status = 'approved'
  returning views
$$;

-- ---------------------------------------------------------------------
-- คำขอดาวน์โหลดไฟล์วิจัย
-- token_hash = sha256 ของรหัสในลิงก์ติดตามคำขอ (เซิร์ฟเวอร์สร้างรหัส — ฐานข้อมูลไม่เก็บรหัสจริง)
-- ---------------------------------------------------------------------
create table if not exists public.research_requests (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.work_submissions(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  requester_name text not null check (length(requester_name) between 2 and 120),
  organization text not null check (length(organization) between 2 and 200),
  requester_role text check (length(requester_role) <= 60),
  contact text not null check (length(contact) between 5 and 120),
  purpose text not null check (length(purpose) between 2 and 60),
  purpose_detail text check (length(purpose_detail) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid references public.staff(id) on delete set null,
  decided_by_name text,
  decided_at timestamptz,
  reason text check (length(reason) <= 500),
  expires_at timestamptz,
  download_count integer not null default 0,
  last_download_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists research_requests_status_idx on public.research_requests (status, created_at desc);
create index if not exists research_requests_sub_idx on public.research_requests (submission_id);
create index if not exists research_requests_contact_idx on public.research_requests (lower(contact), created_at);

alter table public.research_requests enable row level security;
drop policy if exists research_requests_read on public.research_requests;
create policy research_requests_read on public.research_requests for select to authenticated
  using ((select public.can_approve_research()));
revoke all on public.research_requests from public, anon, authenticated;
grant select on public.research_requests to authenticated;
grant select, insert, update, delete on public.research_requests to service_role;

/** จำนวนดาวน์โหลดสูงสุดต่อคำขอ และอายุลิงก์หลังอนุมัติ */
create or replace function public.research_request_limits(out max_downloads int, out valid_days int)
language sql immutable as $$ select 5, 7 $$;

-- ผู้ขอ (ไม่ต้องเข้าสู่ระบบ) ส่งคำขอ
create or replace function public.research_request_create(p_id uuid, p_hash text, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_contact text := lower(trim(coalesce(p ->> 'contact', '')));
begin
  if not exists (select 1 from work_submissions where id = p_id and kind = 'research' and status = 'approved') then
    raise exception 'ไม่พบงานวิจัยนี้ในคลัง' using errcode = 'P0002';
  end if;
  if coalesce((p ->> 'consent')::boolean, false) is not true then
    raise exception 'กรุณายอมรับเงื่อนไขการใช้ผลงานและการเก็บข้อมูลส่วนบุคคล' using errcode = '22023';
  end if;
  if length(trim(coalesce(p ->> 'name', ''))) < 2 then raise exception 'กรุณากรอกชื่อ-สกุล' using errcode = '22023'; end if;
  if length(trim(coalesce(p ->> 'organization', ''))) < 2 then raise exception 'กรุณากรอกหน่วยงาน/สถานศึกษา' using errcode = '22023'; end if;
  if length(v_contact) < 5 then raise exception 'กรุณากรอกอีเมลหรือเบอร์โทรศัพท์' using errcode = '22023'; end if;
  if length(trim(coalesce(p ->> 'purpose', ''))) < 2 then raise exception 'กรุณาเลือกวัตถุประสงค์' using errcode = '22023'; end if;
  -- กันการส่งซ้ำ/สแปม
  if (select count(*) from research_requests where lower(contact) = v_contact and created_at > now() - interval '1 day') >= 5 then
    raise exception 'ส่งคำขอได้ไม่เกิน 5 รายการต่อวัน กรุณาลองใหม่พรุ่งนี้' using errcode = '22023';
  end if;
  if (select count(*) from research_requests where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'มีคำขอจำนวนมากในขณะนี้ กรุณาลองใหม่ภายหลัง' using errcode = '22023';
  end if;
  -- PDPA: ลบคำขอที่เก่ากว่า 1 ปี
  delete from research_requests where created_at < now() - interval '365 days';
  insert into research_requests (submission_id, token_hash, requester_name, organization, requester_role, contact, purpose, purpose_detail)
  values (p_id, p_hash, left(trim(p ->> 'name'), 120), left(trim(p ->> 'organization'), 200), left(nullif(trim(p ->> 'role'), ''), 60),
    left(trim(p ->> 'contact'), 120), left(trim(p ->> 'purpose'), 60), left(nullif(trim(p ->> 'purpose_detail'), ''), 1000))
  returning id into v_id;
  return v_id;
end $$;

-- สถานะคำขอจากลิงก์ติดตาม (ไม่คืนข้อมูลติดต่อ)
create or replace function public.research_request_status(p_hash text)
returns table (id uuid, ref text, status text, research_id uuid, title text, author text, requester_name text, created_at timestamptz,
  decided_at timestamptz, reason text, expires_at timestamptz, downloads_left integer, available boolean)
language sql stable security definer set search_path = public as $$
  select r.id, 'R-' || upper(left(replace(r.id::text, '-', ''), 8)), r.status, w.id, w.title,
    coalesce(s.prefix, '') || s.first_name || ' ' || s.last_name, r.requester_name, r.created_at, r.decided_at, r.reason, r.expires_at,
    greatest(0, (research_request_limits()).max_downloads - r.download_count),
    r.status = 'approved' and r.expires_at > now() and r.download_count < (research_request_limits()).max_downloads and w.status = 'approved'
  from research_requests r join work_submissions w on w.id = r.submission_id join staff s on s.id = w.staff_id
  where r.token_hash = p_hash
$$;

-- ผอ./ผู้ดูแลระบบ อนุมัติหรือไม่อนุมัติคำขอ
create or replace function public.research_request_decide(p_id uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_approve_research() then raise exception 'อนุมัติคำขอได้เฉพาะผู้อำนวยการหรือผู้ดูแลระบบ' using errcode = '42501'; end if;
  if p_status not in ('approved', 'rejected', 'pending') then raise exception 'สถานะไม่ถูกต้อง' using errcode = '22023'; end if;
  if p_status = 'rejected' and coalesce(trim(p_reason), '') = '' then raise exception 'กรุณาระบุเหตุผลที่ไม่อนุมัติ' using errcode = '22023'; end if;
  update research_requests set status = p_status,
    decided_by = case when p_status = 'pending' then null else my_staff_id() end,
    decided_by_name = case when p_status = 'pending' then null else current_staff_name() end,
    decided_at = case when p_status = 'pending' then null else now() end,
    reason = left(nullif(trim(p_reason), ''), 500),
    expires_at = case when p_status = 'approved' then now() + make_interval(days => (research_request_limits()).valid_days) end,
    download_count = case when p_status = 'approved' then 0 else download_count end
  where id = p_id;
  if not found then raise exception 'ไม่พบคำขอ' using errcode = 'P0002'; end if;
end $$;

-- เซิร์ฟเวอร์ใช้ตอนดาวน์โหลด: ตรวจสิทธิ์ + นับครั้ง (คืนรหัสงาน เลขอ้างอิง)
create or replace function public.research_request_consume(p_hash text)
returns table (submission_id uuid, ref text, media_url text, title text)
language plpgsql security definer set search_path = public as $$
declare r research_requests;
begin
  select * into r from research_requests where token_hash = p_hash for update;
  if r.id is null or r.status <> 'approved' or r.expires_at <= now() or r.download_count >= (research_request_limits()).max_downloads then return; end if;
  if not exists (select 1 from work_submissions w where w.id = r.submission_id and w.status = 'approved') then return; end if;
  update research_requests set download_count = download_count + 1, last_download_at = now() where id = r.id;
  update work_submissions set downloads = downloads + 1 where id = r.submission_id;
  return query select w.id, 'R-' || upper(left(replace(r.id::text, '-', ''), 8)), w.media_url, w.title from work_submissions w where w.id = r.submission_id;
end $$;

-- จำนวนคำขอรออนุมัติ (กล่องงานที่รอท่าน)
create or replace function public.research_request_pending() returns integer
language sql stable security definer set search_path = public as $$
  select case when can_approve_research() then (select count(*)::int from research_requests where status = 'pending') else 0 end
$$;

-- ---------------------------------------------------------------------
-- นำเข้างานวิจัยจากระบบคลังวิจัยเดิม (ชีต Research) — ผอ./ผู้ดูแลระบบ · นำเข้าซ้ำได้
-- ไฟล์เดิมเป็นลิงก์ Google Drive/Docs (เก็บใน media_url — ไม่แสดงในหน้าสาธารณะ ใช้ตอนดาวน์โหลดที่อนุมัติแล้วเท่านั้น)
-- p = [{legacy_id, staff_id, year, term, title, learning_area, grade_label, research_type, url, views, downloads, tags, submitted_at}]
-- ---------------------------------------------------------------------
create or replace function public.research_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_new int := 0; v_upd int := 0; v_inserted boolean;
begin
  if not can_approve_research() then
    raise exception 'นำเข้าได้เฉพาะผู้อำนวยการหรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  for r in select * from jsonb_array_elements(p) loop
    insert into work_submissions as w (kind, staff_id, year, term, learning_area, grade_label, title, media_type, media_url, tags, views, downloads,
      status, submitted_at, created_at, reviewed_at, legacy_id)
    values ('research', (r ->> 'staff_id')::uuid, (r ->> 'year')::int, (r ->> 'term')::smallint, nullif(r ->> 'learning_area', ''),
      nullif(r ->> 'grade_label', ''), left(coalesce(nullif(trim(r ->> 'title'), ''), '-'), 300), nullif(r ->> 'research_type', ''),
      nullif(r ->> 'url', ''), left(nullif(trim(r ->> 'tags'), ''), 300),
      greatest(0, coalesce((r ->> 'views')::int, 0)), greatest(0, coalesce((r ->> 'downloads')::int, 0)), 'approved',
      (r ->> 'submitted_at')::timestamptz, (r ->> 'submitted_at')::timestamptz, (r ->> 'submitted_at')::timestamptz, r ->> 'legacy_id')
    on conflict (legacy_id) do update set title = excluded.title, learning_area = excluded.learning_area, grade_label = excluded.grade_label,
      media_type = excluded.media_type, media_url = excluded.media_url, tags = coalesce(excluded.tags, w.tags),
      views = greatest(w.views, excluded.views), downloads = greatest(w.downloads, excluded.downloads), updated_at = now()
    returning (xmax = 0) into v_inserted;
    if v_inserted then v_new := v_new + 1; else v_upd := v_upd + 1; end if;
  end loop;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'work_submissions', 'research_import', 'insert', format('นำเข้างานวิจัยจากระบบเดิม ใหม่ %s ปรับปรุง %s', v_new, v_upd));
  return jsonb_build_object('inserted', v_new, 'updated', v_upd);
end $$;

-- สิทธิ์เรียกฟังก์ชัน
revoke execute on function public.research_library() from public;
revoke execute on function public.research_hit(uuid) from public;
revoke execute on function public.research_request_create(uuid, text, jsonb) from public;
revoke execute on function public.research_request_status(text) from public;
grant execute on function public.research_library() to anon, authenticated;
grant execute on function public.research_hit(uuid) to anon, authenticated;
grant execute on function public.research_request_create(uuid, text, jsonb) to anon, authenticated;
grant execute on function public.research_request_status(text) to anon, authenticated;
revoke execute on function public.research_request_limits() from public;
grant execute on function public.research_request_limits() to anon, authenticated, service_role;
revoke execute on function public.research_request_decide(uuid, text, text) from public, anon;
revoke execute on function public.research_request_pending() from public, anon;
revoke execute on function public.research_import(jsonb) from public, anon;
revoke execute on function public.can_approve_research() from public, anon;
grant execute on function public.research_request_decide(uuid, text, text) to authenticated;
grant execute on function public.research_request_pending() to authenticated;
grant execute on function public.research_import(jsonb) to authenticated;
grant execute on function public.can_approve_research() to authenticated;
-- ดาวน์โหลดผ่านเซิร์ฟเวอร์เท่านั้น
revoke execute on function public.research_request_consume(text) from public, anon, authenticated;
grant execute on function public.research_request_consume(text) to service_role;
