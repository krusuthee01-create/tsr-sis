-- นำเข้าข้อมูล วPA จากระบบเดิม: ให้ผู้ดูแล วPA (ผอ. / ผู้บริหาร / ผู้ดูแลระบบ) นำเข้าได้ ตรงกับสิทธิ์เปิดหน้านำเข้า
-- เดิมจำกัดเฉพาะ admin ทำให้ ผอ./ผู้บริหาร กดนำเข้าแล้วถูกปฏิเสธ (403) ไม่มีข้อมูลเข้าระบบเลย
create or replace function public.pa_import(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; m jsonb; v_sub int := 0; v_eval int := 0; v_mem int := 0; v_ext int; v_ms uuid; v_n int; v_avg numeric; v_min numeric;
begin
  if not pa_is_admin() then raise exception 'นำเข้าได้เฉพาะผู้ดูแล วPA (ผอ. ผู้บริหาร หรือผู้ดูแลระบบ)' using errcode = '42501'; end if;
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

revoke execute on function public.pa_import(jsonb) from public, anon;
grant execute on function public.pa_import(jsonb) to authenticated;
