-- PLC: นำเข้าระบบเดิมเก็บรายการพิจารณาแผน (plan_check) ของ PLC-2 ด้วย
create or replace function public.plc_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; m jsonb; v_id uuid; v_new int := 0; v_upd int := 0; v_ins boolean; v_seq int; v_t record; v_d date;
begin
  if not (is_director() or has_any_role(array['admin'])) then
    raise exception 'นำเข้าได้เฉพาะผู้อำนวยการหรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  for r in select * from jsonb_array_elements(p) loop
    v_d := (r ->> 'act_date')::date;
    select t.year, t.term into v_t from term_of_date(v_d) t;
    insert into plc_records as x (legacy_id, legacy_type, created_by, year, term, act_date, start_time, end_time, hours, round_no,
      learning_area, group_name, title, topic_type, cycle_step, location, issue, cause, principle, activity, result, application,
      model_staff_id, model_name, subject_label, class_label, lesson_topic, plan_check, plan_file, photos, video_url, legacy_pdf, status, created_at)
    values (r ->> 'legacy_id', nullif(r ->> 'legacy_type', ''), nullif(r ->> 'created_by', '')::uuid, v_t.year, v_t.term, v_d,
      nullif(r ->> 'start_time', '')::time, nullif(r ->> 'end_time', '')::time,
      case when (r ->> 'hours') ~ '^\d+(\.\d+)?$' and (r ->> 'hours')::numeric between 0.5 and 24 then round((r ->> 'hours')::numeric, 1) end,
      case when (r ->> 'round_no') ~ '^\d{1,2}$' and (r ->> 'round_no')::int between 1 and 99 then (r ->> 'round_no')::smallint end,
      nullif(trim(r ->> 'learning_area'), ''), left(coalesce(nullif(trim(r ->> 'group_name'), ''), '-'), 200),
      left(coalesce(nullif(trim(r ->> 'title'), ''), '-'), 300), coalesce(nullif(r ->> 'topic_type', ''), 'other'), nullif(r ->> 'cycle_step', ''),
      left(nullif(trim(r ->> 'location'), ''), 300), left(nullif(trim(r ->> 'issue'), ''), 8000), left(nullif(trim(r ->> 'cause'), ''), 8000),
      left(nullif(trim(r ->> 'principle'), ''), 8000), left(nullif(trim(r ->> 'activity'), ''), 12000),
      left(nullif(trim(r ->> 'result'), ''), 8000), left(nullif(trim(r ->> 'application'), ''), 8000),
      nullif(r ->> 'model_staff_id', '')::uuid, left(nullif(trim(r ->> 'model_name'), ''), 200), left(nullif(trim(r ->> 'subject_label'), ''), 200),
      left(nullif(trim(r ->> 'class_label'), ''), 60), left(nullif(trim(r ->> 'lesson_topic'), ''), 300),
      case when jsonb_typeof(r -> 'plan_check') = 'object' and length((r -> 'plan_check')::text) <= 4000 then r -> 'plan_check' else '{}'::jsonb end,
      case when r ->> 'plan_file' ~ '^https://' then left(r ->> 'plan_file', 2000) end,
      coalesce((select array_agg(left(x, 2000)) from (select jsonb_array_elements_text(coalesce(r -> 'photos', '[]')) x limit 6) s where x ~ '^https://'), '{}'),
      case when r ->> 'video_url' ~ '^https?://\S+$' then r ->> 'video_url' end,
      case when r ->> 'legacy_pdf' ~ '^https://' then left(r ->> 'legacy_pdf', 2000) end,
      'submitted', coalesce(nullif(r ->> 'created_at', '')::timestamptz, now()))
    on conflict (legacy_id) do update set act_date = excluded.act_date, start_time = excluded.start_time, end_time = excluded.end_time,
      hours = excluded.hours, round_no = excluded.round_no, learning_area = excluded.learning_area, group_name = excluded.group_name,
      title = excluded.title, topic_type = excluded.topic_type, cycle_step = excluded.cycle_step, location = excluded.location,
      issue = excluded.issue, cause = excluded.cause, principle = excluded.principle, activity = excluded.activity, result = excluded.result,
      application = excluded.application, model_staff_id = excluded.model_staff_id, model_name = excluded.model_name,
      subject_label = excluded.subject_label, class_label = excluded.class_label, lesson_topic = excluded.lesson_topic, plan_check = excluded.plan_check,
      plan_file = excluded.plan_file, photos = excluded.photos, video_url = excluded.video_url, legacy_pdf = excluded.legacy_pdf
    returning id, (xmax = 0) into v_id, v_ins;
    if v_ins then v_new := v_new + 1; else v_upd := v_upd + 1; end if;
    delete from plc_members where plc_id = v_id;
    v_seq := 0;
    for m in select * from jsonb_array_elements(coalesce(r -> 'members', '[]')) loop
      continue when coalesce(trim(m ->> 'name'), '') = '' or v_seq >= 60;
      v_seq := v_seq + 1;
      insert into plc_members (plc_id, seq, staff_id, name, role)
      values (v_id, v_seq, nullif(m ->> 'staff_id', '')::uuid, left(trim(m ->> 'name'), 200), left(nullif(trim(m ->> 'role'), ''), 60))
      on conflict (plc_id, staff_id) where staff_id is not null do nothing;
    end loop;
  end loop;
  insert into audit_log (actor, actor_name, table_name, record_key, action, note)
  values (auth.uid(), current_staff_name(), 'plc_records', 'plc_import', 'insert', format('นำเข้าบันทึก PLC จากระบบเดิม ใหม่ %s ปรับปรุง %s', v_new, v_upd));
  return jsonb_build_object('inserted', v_new, 'updated', v_upd);
end $$;

revoke all on function public.plc_import(jsonb) from public, anon;
grant execute on function public.plc_import(jsonb) to authenticated;
