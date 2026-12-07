-- นิเทศภายใน รอบ 2: นำเข้าข้อมูลจากระบบเดิม (Google Sheets) — รันซ้ำได้
-- 1) เวลาว่างได้ (ข้อมูลเดิมบางรายการไม่มีเวลา/บันทึกเวลาผิด) · รายการใหม่ยังบังคับเวลาใน sup_save_booking
-- 2) ประวัติ "นำเข้าจากระบบเดิม"
-- 3) sup_import(p) — ผู้ประสานงาน (ผอ./วิชาการ) หรือผู้ดูแลระบบ

alter table public.supervision_bookings alter column start_time drop not null;
alter table public.supervision_bookings alter column end_time drop not null;

alter table public.supervision_events drop constraint if exists supervision_events_action_check;
alter table public.supervision_events add constraint supervision_events_action_check
  check (action in ('book', 'edit', 'approve', 'return', 'reassign', 'cancel', 'file', 'unfile',
    'docs', 'docs_pass', 'docs_revision', 'photo', 'publish', 'unpublish', 'acknowledge', 'import'));

-- รายการที่ถูกแก้ไขในระบบใหม่แล้ว (มีประวัติอื่นนอกจากการนำเข้า) — นำเข้าซ้ำไม่ทับ
create or replace function public.sup_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; f jsonb; e jsonb; v_id uuid; v_ins boolean;
  v_new int := 0; v_upd int := 0; v_kept int := 0; v_ev int := 0; v_files int := 0; v_skip int := 0;
  v_staff uuid; v_sup uuid; v_date date; v_year int; v_term int; v_period int; v_start time; v_end time;
  v_status text; v_has_docs boolean; v_created timestamptz;
begin
  if not (sup_is_coordinator() or has_any_role(array['admin'])) then
    raise exception 'นำเข้าได้เฉพาะผู้อำนวยการ ฝ่ายวิชาการ หรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 200 then
    raise exception 'ข้อมูลนำเข้าไม่ถูกต้อง (ครั้งละไม่เกิน 200 รายการ)';
  end if;

  for r in select * from jsonb_array_elements(p) loop
    v_staff := nullif(r ->> 'staff_id', '')::uuid;
    v_date := nullif(r ->> 'obs_date', '')::date;
    if v_staff is null or v_date is null or coalesce(r ->> 'legacy_id', '') = ''
       or not exists (select 1 from staff where id = v_staff) then
      v_skip := v_skip + 1; continue;
    end if;
    v_sup := nullif(r ->> 'supervisor_id', '')::uuid;
    if v_sup is not null and not exists (select 1 from staff where id = v_sup) then v_sup := null; end if;

    v_year := nullif(r ->> 'year', '')::int; v_term := nullif(r ->> 'term', '')::int;
    if v_year is null or v_year not between 2500 and 2700 or v_term is null or v_term not in (1, 2) then
      select t.year, t.term into v_year, v_term from sup_term_of(v_date) t;
    end if;

    v_period := nullif(r ->> 'period', '')::int;
    if v_period is not null and v_period not between 0 and 12 then v_period := null; end if;
    v_start := nullif(r ->> 'start_time', '')::time; v_end := nullif(r ->> 'end_time', '')::time;
    if v_start is null and v_period between 1 and 12 then
      select start_time, end_time into v_start, v_end from periods where no = v_period;
    end if;
    if v_start is not null and v_end is null then v_end := least(v_start + interval '1 hour', time '23:59'); end if;
    if v_start is null or v_end is null or v_end <= v_start then v_start := null; v_end := null; end if;

    v_status := case when r ->> 'status' in ('pending', 'confirmed', 'completed') then r ->> 'status' else 'completed' end;
    v_has_docs := jsonb_array_length(coalesce(r -> 'files', '[]')) > 0 or coalesce(r ->> 'video_url', '') <> '';
    v_created := coalesce(nullif(r ->> 'created_at', '')::timestamptz, v_date::timestamptz);

    v_id := null;
    insert into supervision_bookings as b (year, term, staff_id, obs_date, period, start_time, end_time, room_label, subject_label,
      learning_area, topic, status, supervisor_id, admin_note, video_url, doc_note, doc_status, doc_reviewed_at, legacy_id, created_at, updated_at)
    values (v_year, v_term, v_staff, v_date, v_period, v_start, v_end,
      left(coalesce(nullif(trim(r ->> 'room_label'), ''), 'ไม่ระบุ'), 60),
      left(coalesce(nullif(trim(r ->> 'subject_label'), ''), 'ไม่ระบุ'), 200),
      nullif(left(trim(coalesce(r ->> 'learning_area', '')), 100), ''),
      nullif(left(trim(coalesce(r ->> 'topic', '')), 500), ''),
      v_status, v_sup, nullif(left(trim(coalesce(r ->> 'admin_note', '')), 1000), ''),
      nullif(left(r ->> 'video_url', 2000), ''), nullif(left(trim(coalesce(r ->> 'doc_note', '')), 2000), ''),
      case when v_has_docs then case when v_status = 'completed' then 'passed' else 'pending' end end,
      case when v_has_docs and v_status = 'completed' then v_created end,
      left(r ->> 'legacy_id', 100), v_created, now())
    on conflict (legacy_id) do update set
      year = excluded.year, term = excluded.term, staff_id = excluded.staff_id, obs_date = excluded.obs_date, period = excluded.period,
      start_time = excluded.start_time, end_time = excluded.end_time, room_label = excluded.room_label, subject_label = excluded.subject_label,
      learning_area = excluded.learning_area, topic = excluded.topic, status = excluded.status, supervisor_id = excluded.supervisor_id,
      admin_note = excluded.admin_note, video_url = excluded.video_url, doc_note = excluded.doc_note, doc_status = excluded.doc_status,
      doc_reviewed_at = excluded.doc_reviewed_at, updated_at = now()
    where not exists (select 1 from supervision_events ev where ev.booking_id = b.id and ev.action <> 'import')
    returning id, (xmax = 0) into v_id, v_ins;

    if v_id is null then v_kept := v_kept + 1; continue; end if;
    if v_ins then v_new := v_new + 1; else v_upd := v_upd + 1; end if;

    -- ไฟล์/ลิงก์เดิม (ลิงก์ Google Drive) — แทนที่ทั้งชุดทุกครั้งที่นำเข้า (ไม่แตะไฟล์ที่อัปโหลดในระบบใหม่)
    delete from supervision_files where booking_id = v_id and drive_file_id is null;
    for f in select * from jsonb_array_elements(coalesce(r -> 'files', '[]')) loop
      if coalesce(f ->> 'url', '') ~ '^https://' and f ->> 'kind' in ('plan', 'media', 'other', 'photo') then
        insert into supervision_files (booking_id, staff_id, kind, external_url, name, created_at)
        values (v_id, v_staff, f ->> 'kind', left(f ->> 'url', 2000), left(coalesce(nullif(trim(f ->> 'name'), ''), 'ไฟล์'), 200), v_created);
        v_files := v_files + 1;
      end if;
    end loop;

    e := r -> 'evaluation';
    if e is not null and jsonb_typeof(e) = 'object' then
      insert into supervision_evaluations as x (booking_id, staff_id, supervisor_id, supervisor_name, questions, scores, sections,
        raw_score, max_score, percent, rating, strengths, improvements, suggestions, status, legacy_format, published_at, created_at, updated_at)
      values (v_id, v_staff, v_sup, nullif(left(trim(coalesce(e ->> 'supervisor_name', '')), 200), ''),
        coalesce(e -> 'questions', '[]'), coalesce(e -> 'scores', '{}'), coalesce(e -> 'sections', '[]'),
        nullif(e ->> 'raw_score', '')::numeric::int, nullif(e ->> 'max_score', '')::numeric::int,
        least(100, greatest(0, nullif(e ->> 'percent', '')::numeric)),
        nullif(left(trim(coalesce(e ->> 'rating', '')), 50), ''),
        nullif(left(trim(coalesce(e ->> 'strengths', '')), 5000), ''), nullif(left(trim(coalesce(e ->> 'improvements', '')), 5000), ''),
        nullif(left(trim(coalesce(e ->> 'suggestions', '')), 5000), ''),
        case when e ->> 'status' = 'draft' then 'draft' else 'published' end,
        coalesce((e ->> 'legacy_format')::boolean, false),
        case when e ->> 'status' = 'draft' then null else coalesce(nullif(e ->> 'published_at', '')::timestamptz, v_created) end,
        v_created, now())
      on conflict (booking_id) do update set supervisor_id = excluded.supervisor_id, supervisor_name = excluded.supervisor_name,
        questions = excluded.questions, scores = excluded.scores, sections = excluded.sections, raw_score = excluded.raw_score,
        max_score = excluded.max_score, percent = excluded.percent, rating = excluded.rating, strengths = excluded.strengths,
        improvements = excluded.improvements, suggestions = excluded.suggestions, status = excluded.status,
        legacy_format = excluded.legacy_format, published_at = excluded.published_at, updated_at = now();
      v_ev := v_ev + 1;
    end if;

    if v_ins then
      insert into supervision_events (booking_id, owner_id, actor_id, actor_name, action, note)
      values (v_id, v_staff, my_staff_id(), current_staff_name(), 'import', 'นำเข้าจากระบบเดิม ' || left(r ->> 'legacy_id', 100));
    end if;
  end loop;

  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'supervision_bookings', 'import', 'insert',
    format('นำเข้านิเทศจากระบบเดิม ใหม่ %s ปรับปรุง %s คงไว้ %s ผลประเมิน %s ไฟล์ %s ข้าม %s', v_new, v_upd, v_kept, v_ev, v_files, v_skip));

  return jsonb_build_object('inserted', v_new, 'updated', v_upd, 'kept', v_kept, 'evaluations', v_ev, 'files', v_files, 'skipped', v_skip);
end $$;

revoke execute on function public.sup_import(jsonb) from public, anon;
grant execute on function public.sup_import(jsonb) to authenticated;
