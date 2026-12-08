-- ฟังก์ชันที่เรียกได้เฉพาะเซิร์ฟเวอร์: ผู้ใช้ที่เข้าสู่ระบบ/ผู้ไม่เข้าสู่ระบบต้องเรียกไม่ได้ (หลังรันทุก migration)
do $$
declare r record; bad text := '';
begin
  for r in
    select p.oid::regprocedure::text fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'research_request_consume', 'saraban_add_file', 'saraban_out_add_file', 'saraban_due_reminders',
      'saraban_auto_close', 'saraban_books_archive_trg', 'saraban_drive_mark', 'saraban_drive_sync_queue',
      'work_add_file', 'sup_add_file', 'sup_event', 'sup_docs_ready', 'pa_submit_core', 'pa_save_form_core',
      'event_due_reminders', 'event_daily_digest', 'scheduler_claim', 'ics_events', 'event_audience')
  loop
    if has_function_privilege('authenticated', r.fn, 'execute') or has_function_privilege('anon', r.fn, 'execute') then
      bad := bad || ' ' || r.fn;
    end if;
    if not has_function_privilege('service_role', r.fn, 'execute') then
      raise exception 'service_role เรียก % ไม่ได้', r.fn;
    end if;
  end loop;
  if bad <> '' then raise exception 'ฟังก์ชันเฉพาะเซิร์ฟเวอร์ถูกเปิดให้ผู้ใช้:%', bad; end if;
end $$;
