-- =====================================================================
-- ระยะที่ 2 ย้ายจาก GAS: คลังสื่อการเรียนรู้ (ส่งสื่อการสอน)
-- ใช้ตาราง work_submissions เดิม (kind = 'teaching_media') — ส่ง → ผอ. ตรวจ → อนุมัติแล้วขึ้นคลังสาธารณะ
-- สื่อเป็นได้ทั้งลิงก์ (เกม/เว็บ/YouTube/Canva …) และไฟล์ที่อัปโหลดเข้า Google Drive ของโรงเรียน
-- หน้าคลังสาธารณะ (/library) อ่านผ่านฟังก์ชัน media_library() เท่านั้น — anon ไม่มีสิทธิ์อ่านตารางโดยตรง
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

alter table public.work_submissions drop constraint if exists work_submissions_kind_check;
alter table public.work_submissions add constraint work_submissions_kind_check
  check (kind in ('lesson_plan', 'post_teaching', 'teaching_media'));
alter table public.work_submissions add column if not exists media_type text;
alter table public.work_submissions add column if not exists media_url text;
alter table public.work_submissions add column if not exists views integer not null default 0;
alter table public.work_submissions drop constraint if exists work_submissions_media_url_check;
alter table public.work_submissions add constraint work_submissions_media_url_check
  check (media_url is null or (media_url ~ '^https?://' and length(media_url) <= 2000));
create index if not exists work_submissions_media_idx on public.work_submissions (kind, status) where kind = 'teaching_media';

-- ---------------------------------------------------------------------
-- ครูสร้าง/แก้ไขรายละเอียดงาน — สื่อที่มีลิงก์ถือว่า "ส่งแล้ว" ทันที (ไม่ต้องแนบไฟล์)
-- ---------------------------------------------------------------------
create or replace function public.work_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_me uuid := my_staff_id(); v_id uuid := p_id; v_sub work_submissions; v_url text; v_name text;
begin
  if v_me is null then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  if coalesce(trim(p ->> 'title'), '') = '' then raise exception 'กรุณาระบุชื่องาน' using errcode = '22023'; end if;
  v_url := nullif(trim(coalesce(p ->> 'media_url', '')), '');
  if v_url is not null and v_url !~ '^https?://' then raise exception 'ลิงก์สื่อต้องขึ้นต้นด้วย https://' using errcode = '22023'; end if;
  if v_id is null then
    insert into work_submissions (kind, staff_id, year, term, learning_area, subject_code, title, grade_label, note, media_type, media_url)
    values (p ->> 'kind', v_me, (p ->> 'year')::int, (p ->> 'term')::smallint, nullif(trim(p ->> 'learning_area'), ''),
      nullif(trim(p ->> 'subject_code'), ''), trim(p ->> 'title'), nullif(trim(p ->> 'grade_label'), ''), nullif(trim(p ->> 'note'), ''),
      case when p ->> 'kind' = 'teaching_media' then nullif(trim(p ->> 'media_type'), '') end,
      case when p ->> 'kind' = 'teaching_media' then v_url end)
    returning id into v_id;
  else
    select * into v_sub from work_submissions where id = v_id for update;
    if v_sub.id is null or v_sub.staff_id <> v_me then raise exception 'แก้ไขได้เฉพาะงานของตนเอง' using errcode = '42501'; end if;
    if v_sub.status = 'approved' then raise exception 'งานนี้อนุมัติแล้ว แก้ไขไม่ได้' using errcode = '22023'; end if;
    update work_submissions set learning_area = nullif(trim(p ->> 'learning_area'), ''), subject_code = nullif(trim(p ->> 'subject_code'), ''),
      title = trim(p ->> 'title'), grade_label = nullif(trim(p ->> 'grade_label'), ''), note = nullif(trim(p ->> 'note'), ''),
      year = coalesce((p ->> 'year')::int, year), term = coalesce((p ->> 'term')::smallint, term),
      media_type = case when kind = 'teaching_media' then nullif(trim(p ->> 'media_type'), '') end,
      media_url = case when kind = 'teaching_media' then v_url end,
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

-- ลบไฟล์: สื่อที่มีลิงก์แล้วลบไฟล์สุดท้ายได้
create or replace function public.work_remove_file(p_file uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_f work_files; v_sub work_submissions;
begin
  select * into v_f from work_files where id = p_file;
  select * into v_sub from work_submissions where id = v_f.submission_id for update;
  if v_sub.id is null or v_sub.staff_id <> my_staff_id() then raise exception 'ลบได้เฉพาะไฟล์ของตนเอง' using errcode = '42501'; end if;
  if v_sub.status = 'approved' then raise exception 'งานนี้อนุมัติแล้ว ลบไฟล์ไม่ได้' using errcode = '22023'; end if;
  if v_sub.status <> 'draft' and v_sub.media_url is null and (select count(*) from work_files where submission_id = v_sub.id) <= 1 then
    raise exception 'ต้องมีไฟล์อย่างน้อย 1 ไฟล์ (อัปโหลดไฟล์ใหม่ก่อนแล้วจึงลบไฟล์เดิม)' using errcode = '22023';
  end if;
  delete from work_files where id = p_file;
  insert into work_events (submission_id, owner_id, actor_id, actor_name, action, note)
  values (v_sub.id, v_sub.staff_id, v_sub.staff_id, current_staff_name(), 'unfile', v_f.name);
  return v_f.drive_file_id;
end $$;

-- ---------------------------------------------------------------------
-- คลังสาธารณะ: เฉพาะสื่อที่ ผอ. อนุมัติแล้ว · เปิดเผยเฉพาะชื่อสื่อ กลุ่มสาระ ประเภท ชื่อครู ลิงก์ ยอดชม
-- ---------------------------------------------------------------------
create or replace function public.media_library()
returns table (id uuid, title text, learning_area text, grade_label text, media_type text, url text, has_file boolean,
  file_name text, creator text, views integer, published date)
language sql stable security definer set search_path = public as $$
  select w.id, w.title, w.learning_area, w.grade_label, w.media_type, w.media_url,
    exists (select 1 from work_files f where f.submission_id = w.id),
    (select f.name from work_files f where f.submission_id = w.id order by f.created_at limit 1),
    coalesce(s.prefix, '') || s.first_name || ' ' || s.last_name, w.views,
    (coalesce(w.submitted_at, w.created_at) at time zone 'Asia/Bangkok')::date
  from work_submissions w join staff s on s.id = w.staff_id
  where w.kind = 'teaching_media' and w.status = 'approved'
  order by coalesce(w.submitted_at, w.created_at) desc
$$;

-- นับยอดชมเมื่อเปิดสื่อ — คืนลิงก์ภายนอก (null = สื่อเป็นไฟล์ หรือไม่พบ/ยังไม่อนุมัติ)
create or replace function public.media_hit(p_id uuid) returns text
language sql volatile security definer set search_path = public as $$
  update work_submissions set views = views + 1
  where id = p_id and kind = 'teaching_media' and status = 'approved'
  returning media_url
$$;

revoke execute on function public.media_library() from public;
revoke execute on function public.media_hit(uuid) from public;
grant execute on function public.media_library() to anon, authenticated;
grant execute on function public.media_hit(uuid) to anon, authenticated;
revoke execute on function public.work_save(uuid, jsonb) from public, anon;
revoke execute on function public.work_remove_file(uuid) from public, anon;
grant execute on function public.work_save(uuid, jsonb) to authenticated;
grant execute on function public.work_remove_file(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- นำเข้าสื่อจากระบบคลังสื่อเดิม (ชีต Media) — ผอ./ผู้ดูแลระบบ · นำเข้าซ้ำได้ (ปรับปรุงชื่อ/ลิงก์/ยอดชม)
-- สื่อเดิมใช้งานอยู่แล้ว จึงนำเข้าเป็น "อนุมัติแล้ว" ขึ้นคลังทันที
-- p = [{legacy_id, staff_id, year, term, title, learning_area, media_type, media_url, views, submitted_at}]
-- ---------------------------------------------------------------------
create or replace function public.media_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_new int := 0; v_upd int := 0; v_inserted boolean;
begin
  if not (is_director() or has_any_role(array['admin'])) then
    raise exception 'นำเข้าได้เฉพาะผู้อำนวยการหรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  for r in select * from jsonb_array_elements(p) loop
    insert into work_submissions as w (kind, staff_id, year, term, learning_area, title, media_type, media_url, views, status,
      submitted_at, created_at, reviewed_at, legacy_id)
    values ('teaching_media', (r ->> 'staff_id')::uuid, (r ->> 'year')::int, (r ->> 'term')::smallint, nullif(r ->> 'learning_area', ''),
      left(coalesce(nullif(trim(r ->> 'title'), ''), '-'), 300), nullif(r ->> 'media_type', ''), r ->> 'media_url',
      greatest(0, coalesce((r ->> 'views')::int, 0)), 'approved',
      (r ->> 'submitted_at')::timestamptz, (r ->> 'submitted_at')::timestamptz, (r ->> 'submitted_at')::timestamptz, r ->> 'legacy_id')
    on conflict (legacy_id) do update set title = excluded.title, learning_area = excluded.learning_area, media_type = excluded.media_type,
      media_url = excluded.media_url, views = greatest(w.views, excluded.views), updated_at = now()
    returning (xmax = 0) into v_inserted;
    if v_inserted then v_new := v_new + 1; else v_upd := v_upd + 1; end if;
  end loop;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'work_submissions', 'media_import', 'insert', format('นำเข้าสื่อจากระบบเดิม ใหม่ %s ปรับปรุง %s', v_new, v_upd));
  return jsonb_build_object('inserted', v_new, 'updated', v_upd);
end $$;
revoke execute on function public.media_import(jsonb) from public, anon;
grant execute on function public.media_import(jsonb) to authenticated;
