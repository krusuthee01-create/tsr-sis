-- =====================================================================
-- ระยะที่ 3 ย้ายจาก GAS: รายงานการพัฒนาตนเอง (อบรม / ประชุม / ศึกษาดูงาน / PLC …)
-- รวม 2 ระบบเดิม: "ระบบรายงานการอบรมออนไลน์" (ภาคเรียน + PDF แบบรายงาน) และ "e-Training" (ปีงบประมาณ + สรุปรายบุคคล)
-- ใช้ตาราง work_submissions เดิม (kind = 'training') — ครูบันทึก → ส่งทันที → ผอ. อนุมัติ/ส่งคืนแก้ไข
-- ปีงบประมาณ (ต.ค.–ก.ย.) และภาคเรียน คำนวณจากวันที่เริ่มกิจกรรม — ครูไม่ต้องกรอก
-- ภาพกิจกรรม / หนังสือคำสั่ง แนบเป็นไฟล์ใน Google Drive ของโรงเรียน (ไม่บังคับ)
-- ไฟล์นี้รันซ้ำได้
-- =====================================================================

alter table public.work_submissions drop constraint if exists work_submissions_kind_check;
alter table public.work_submissions add constraint work_submissions_kind_check
  check (kind in ('lesson_plan', 'post_teaching', 'teaching_media', 'research', 'training'));
alter table public.work_submissions add column if not exists start_date date;
alter table public.work_submissions add column if not exists end_date date;
alter table public.work_submissions add column if not exists hours numeric(6, 1);
-- {doc_no, organizer, format, location, takeaways, benefits, evidence_url}
alter table public.work_submissions add column if not exists details jsonb not null default '{}';
alter table public.work_submissions add column if not exists fiscal_year integer
  generated always as (case when start_date is null then null
    else extract(year from start_date)::int + 543 + case when extract(month from start_date) >= 10 then 1 else 0 end end) stored;
alter table public.work_submissions drop constraint if exists work_submissions_training_check;
alter table public.work_submissions add constraint work_submissions_training_check
  check ((hours is null or (hours > 0 and hours <= 999)) and (end_date is null or start_date is null or end_date >= start_date)
    and length(details::text) <= 20000);
create index if not exists work_submissions_training_idx on public.work_submissions (fiscal_year, status, staff_id) where kind = 'training';

-- ภาคเรียนจากวันที่: พ.ค.–ต.ค. = ภาค 1 · พ.ย.–ธ.ค. = ภาค 2 · ม.ค.–เม.ย. = ภาค 2 ของปีการศึกษาก่อนหน้า (ตรงกับ termOfDate ใน src/lib/work.ts)
create or replace function public.term_of_date(d date, out year int, out term smallint)
language sql immutable as $$
  select case when extract(month from d) <= 4 then extract(year from d)::int + 542 else extract(year from d)::int + 543 end,
         case when extract(month from d) between 5 and 10 then 1 else 2 end::smallint
$$;

-- รายละเอียดรายงานที่รับจากฟอร์ม (ตัดช่องว่าง จำกัดความยาว เก็บเฉพาะคีย์ที่รู้จัก)
create or replace function public.training_details(p jsonb) returns jsonb
language sql immutable as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'doc_no', left(nullif(trim(p ->> 'doc_no'), ''), 200),
    'organizer', left(nullif(trim(p ->> 'organizer'), ''), 300),
    'format', left(nullif(trim(p ->> 'format'), ''), 50),
    'location', left(nullif(trim(p ->> 'location'), ''), 300),
    'takeaways', left(nullif(trim(p ->> 'takeaways'), ''), 8000),
    'benefits', left(nullif(trim(p ->> 'benefits'), ''), 8000),
    'evidence_url', case when trim(coalesce(p ->> 'evidence_url', '')) ~ '^https?://\S+$' then left(trim(p ->> 'evidence_url'), 2000) end))
$$;

-- ---------------------------------------------------------------------
-- ครูสร้าง/แก้ไขรายละเอียดงาน (เพิ่ม: รายงานการพัฒนาตนเอง — ส่งให้ตรวจทันทีโดยไม่ต้องแนบไฟล์)
-- ---------------------------------------------------------------------
create or replace function public.work_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_me uuid := my_staff_id(); v_id uuid := p_id; v_sub work_submissions; v_url text; v_name text; v_kind text;
  v_start date; v_end date; v_hours numeric; v_year int; v_term smallint;
begin
  if v_me is null then raise exception 'กรุณาเข้าสู่ระบบ' using errcode = '42501'; end if;
  if coalesce(trim(p ->> 'title'), '') = '' then raise exception 'กรุณาระบุชื่องาน' using errcode = '22023'; end if;
  v_url := nullif(trim(coalesce(p ->> 'media_url', '')), '');
  if v_url is not null and v_url !~ '^https?://' then raise exception 'ลิงก์สื่อต้องขึ้นต้นด้วย https://' using errcode = '22023'; end if;
  if v_id is null then v_kind := p ->> 'kind'; else select kind into v_kind from work_submissions where id = v_id; end if;

  if v_kind = 'training' then
    begin
      v_start := nullif(p ->> 'start_date', '')::date;
      v_end := coalesce(nullif(p ->> 'end_date', '')::date, v_start);
      v_hours := nullif(p ->> 'hours', '')::numeric;
    exception when others then
      raise exception 'วันที่หรือจำนวนชั่วโมงไม่ถูกต้อง' using errcode = '22023';
    end;
    if v_start is null then raise exception 'กรุณาระบุวันที่เริ่มกิจกรรม' using errcode = '22023'; end if;
    if v_end < v_start then raise exception 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม' using errcode = '22023'; end if;
    if v_start < date '2015-01-01' or v_start > current_date + 366 then raise exception 'วันที่เริ่มกิจกรรมไม่ถูกต้อง (ใช้ปี พ.ศ. ในปฏิทิน)' using errcode = '22023'; end if;
    if v_hours is null or v_hours <= 0 or v_hours > 999 then raise exception 'กรุณาระบุจำนวนชั่วโมง (มากกว่า 0)' using errcode = '22023'; end if;
    if coalesce(trim(p ->> 'media_type'), '') = '' then raise exception 'กรุณาเลือกประเภทกิจกรรม' using errcode = '22023'; end if;
    select t.year, t.term into v_year, v_term from term_of_date(v_start) t;
  end if;

  if v_id is null then
    insert into work_submissions (kind, staff_id, year, term, learning_area, subject_code, title, grade_label, note, media_type, media_url, abstract, tags,
      start_date, end_date, hours, details)
    values (v_kind, v_me, coalesce(v_year, (p ->> 'year')::int), coalesce(v_term, (p ->> 'term')::smallint), nullif(trim(p ->> 'learning_area'), ''),
      nullif(trim(p ->> 'subject_code'), ''), trim(p ->> 'title'), nullif(trim(p ->> 'grade_label'), ''), nullif(trim(p ->> 'note'), ''),
      case when v_kind in ('teaching_media', 'research', 'training') then nullif(trim(p ->> 'media_type'), '') end,
      case when v_kind = 'teaching_media' then v_url end,
      case when v_kind = 'research' then left(nullif(trim(p ->> 'abstract'), ''), 6000) end,
      case when v_kind = 'research' then left(nullif(trim(p ->> 'tags'), ''), 300) end,
      v_start, v_end, round(v_hours, 1), case when v_kind = 'training' then training_details(p) else '{}' end)
    returning id into v_id;
  else
    select * into v_sub from work_submissions where id = v_id for update;
    if v_sub.id is null or v_sub.staff_id <> v_me then raise exception 'แก้ไขได้เฉพาะงานของตนเอง' using errcode = '42501'; end if;
    if v_sub.status = 'approved' then raise exception 'งานนี้อนุมัติแล้ว แก้ไขไม่ได้' using errcode = '22023'; end if;
    update work_submissions set learning_area = nullif(trim(p ->> 'learning_area'), ''), subject_code = nullif(trim(p ->> 'subject_code'), ''),
      title = trim(p ->> 'title'), grade_label = nullif(trim(p ->> 'grade_label'), ''), note = nullif(trim(p ->> 'note'), ''),
      year = coalesce(v_year, (p ->> 'year')::int, year), term = coalesce(v_term, (p ->> 'term')::smallint, term),
      media_type = case when kind in ('teaching_media', 'research', 'training') then nullif(trim(p ->> 'media_type'), '') end,
      media_url = case when kind = 'teaching_media' then v_url else media_url end,
      abstract = case when kind = 'research' then left(nullif(trim(p ->> 'abstract'), ''), 6000) end,
      tags = case when kind = 'research' then left(nullif(trim(p ->> 'tags'), ''), 300) end,
      start_date = case when kind = 'training' then v_start else start_date end,
      end_date = case when kind = 'training' then v_end else end_date end,
      hours = case when kind = 'training' then round(v_hours, 1) else hours end,
      details = case when kind = 'training' then training_details(p) else details end,
      updated_at = now()
    where id = v_id;
  end if;
  -- สื่อแบบลิงก์ / รายงานพัฒนาตนเอง: ร่าง/ส่งคืนแก้ไข → รอตรวจ
  select * into v_sub from work_submissions where id = v_id;
  if v_sub.kind = 'teaching_media' and v_sub.status <> 'draft' and v_sub.media_url is null
     and not exists (select 1 from work_files where submission_id = v_id) then
    raise exception 'กรุณาใส่ลิงก์สื่อ หรือแนบไฟล์สื่อ' using errcode = '22023';
  end if;
  if ((v_sub.kind = 'teaching_media' and v_sub.media_url is not null) or v_sub.kind = 'training') and v_sub.status in ('draft', 'returned') then
    update work_submissions set status = 'pending', submitted_at = case when v_sub.status = 'draft' then now() else submitted_at end, updated_at = now()
    where id = v_id;
    select coalesce(prefix, '') || first_name || ' ' || last_name into v_name from staff where id = v_me;
    insert into work_events (submission_id, owner_id, actor_id, actor_name, action, note)
    values (v_id, v_me, v_me, v_name, case when v_sub.status = 'draft' then 'submit' else 'resubmit' end,
      case when v_sub.kind = 'training' then null else left(v_sub.media_url, 300) end);
  end if;
  return v_id;
end $$;

-- ลบไฟล์: สื่อที่มีลิงก์ และรายงานพัฒนาตนเอง ลบไฟล์สุดท้ายได้ (ไฟล์ไม่บังคับ)
create or replace function public.work_remove_file(p_file uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_f work_files; v_sub work_submissions;
begin
  select * into v_f from work_files where id = p_file;
  select * into v_sub from work_submissions where id = v_f.submission_id for update;
  if v_sub.id is null or v_sub.staff_id <> my_staff_id() then raise exception 'ลบได้เฉพาะไฟล์ของตนเอง' using errcode = '42501'; end if;
  if v_sub.status = 'approved' then raise exception 'งานนี้อนุมัติแล้ว ลบไฟล์ไม่ได้' using errcode = '22023'; end if;
  if v_sub.status <> 'draft' and v_sub.media_url is null and v_sub.kind <> 'training'
     and (select count(*) from work_files where submission_id = v_sub.id) <= 1 then
    raise exception 'ต้องมีไฟล์อย่างน้อย 1 ไฟล์ (อัปโหลดไฟล์ใหม่ก่อนแล้วจึงลบไฟล์เดิม)' using errcode = '22023';
  end if;
  delete from work_files where id = p_file;
  insert into work_events (submission_id, owner_id, actor_id, actor_name, action, note)
  values (v_sub.id, v_sub.staff_id, v_sub.staff_id, current_staff_name(), 'unfile', v_f.name);
  return v_f.drive_file_id;
end $$;

-- ---------------------------------------------------------------------
-- นำเข้ารายงานจาก 2 ระบบเดิม (ผอ./ผู้ดูแลระบบ) · นำเข้าซ้ำได้ (legacy_id เดิมปรับปรุงรายละเอียด/สถานะ)
-- เบราว์เซอร์ตัดรายการซ้ำระหว่าง 2 ระบบก่อนส่งมา
-- p = [{legacy_id, staff_id, title, media_type, learning_area, start_date, end_date, hours, status, details{}, submitted_at,
--       files:[{url, name}]}]
-- ---------------------------------------------------------------------
create or replace function public.training_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; f jsonb; v_id uuid; v_new int := 0; v_upd int := 0; v_inserted boolean; v_start date; v_t record; v_st text;
begin
  if not (is_director() or has_any_role(array['admin'])) then
    raise exception 'นำเข้าได้เฉพาะผู้อำนวยการหรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  for r in select * from jsonb_array_elements(p) loop
    v_start := (r ->> 'start_date')::date;
    select * into v_t from term_of_date(v_start);
    v_st := case when r ->> 'status' in ('approved', 'pending', 'returned') then r ->> 'status' else 'pending' end;
    insert into work_submissions as w (kind, staff_id, year, term, learning_area, title, media_type, start_date, end_date, hours, details,
      status, submitted_at, created_at, reviewed_at, legacy_id)
    values ('training', (r ->> 'staff_id')::uuid, v_t.year, v_t.term, nullif(r ->> 'learning_area', ''),
      left(coalesce(nullif(trim(r ->> 'title'), ''), '-'), 300), coalesce(nullif(r ->> 'media_type', ''), 'อื่นๆ'),
      v_start, greatest(v_start, coalesce((r ->> 'end_date')::date, v_start)), least(999, greatest(0.5, round(coalesce((r ->> 'hours')::numeric, 1), 1))),
      training_details(coalesce(r -> 'details', '{}')), v_st,
      (r ->> 'submitted_at')::timestamptz, (r ->> 'submitted_at')::timestamptz,
      case when v_st = 'pending' then null else (r ->> 'submitted_at')::timestamptz end, r ->> 'legacy_id')
    on conflict (legacy_id) do update set title = excluded.title, media_type = excluded.media_type, learning_area = excluded.learning_area,
      start_date = excluded.start_date, end_date = excluded.end_date, hours = excluded.hours, details = excluded.details,
      year = excluded.year, term = excluded.term, status = excluded.status, updated_at = now()
    returning id, (xmax = 0) into v_id, v_inserted;
    if v_inserted then
      v_new := v_new + 1;
      for f in select * from jsonb_array_elements(coalesce(r -> 'files', '[]')) loop
        if coalesce(f ->> 'url', '') ~ '^https://' then
          insert into work_files (submission_id, staff_id, external_url, name, created_at)
          values (v_id, (r ->> 'staff_id')::uuid, left(f ->> 'url', 2000), left(coalesce(nullif(f ->> 'name', ''), 'ไฟล์'), 200), (r ->> 'submitted_at')::timestamptz);
        end if;
      end loop;
    else
      v_upd := v_upd + 1;
    end if;
  end loop;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'work_submissions', 'training_import', 'insert', format('นำเข้ารายงานพัฒนาตนเองจากระบบเดิม ใหม่ %s ปรับปรุง %s', v_new, v_upd));
  return jsonb_build_object('inserted', v_new, 'updated', v_upd);
end $$;

revoke execute on function public.work_save(uuid, jsonb) from public, anon;
revoke execute on function public.work_remove_file(uuid) from public, anon;
revoke execute on function public.training_import(jsonb) from public, anon;
grant execute on function public.work_save(uuid, jsonb) to authenticated;
grant execute on function public.work_remove_file(uuid) to authenticated;
grant execute on function public.training_import(jsonb) to authenticated;
grant execute on function public.term_of_date(date) to authenticated;
grant execute on function public.training_details(jsonb) to authenticated;
