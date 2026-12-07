-- ปิดฟังก์ชันที่ต้องเรียกได้เฉพาะเซิร์ฟเวอร์ (service_role) อีกครั้ง
-- migration 0027 และ 0029 สั่ง "grant execute on all functions ... to authenticated" ซึ่งเปิดฟังก์ชันเหล่านี้
-- (ที่ migration ก่อนหน้าปิดไว้) ให้ผู้ใช้ที่เข้าสู่ระบบเรียกตรงได้ เช่น บันทึกไฟล์ในนามผู้อื่น
-- ทุก migration ถัดไปที่ grant execute on all functions ต้องปิดรายการนี้ซ้ำ (tests/sql/server_only_grants_test.sql ตรวจให้)
do $$
declare f text;
begin
  foreach f in array array[
    'public.research_request_consume(text)',
    'public.saraban_add_file(uuid, text, text, text, bigint, uuid)',
    'public.saraban_out_add_file(uuid, text, text, bigint, uuid)',
    'public.saraban_due_reminders()',
    'public.saraban_auto_close()',
    'public.saraban_books_archive_trg()',
    'public.saraban_drive_mark(uuid, boolean, boolean)',
    'public.saraban_drive_sync_queue(int)',
    'public.work_add_file(uuid, text, text, bigint, uuid)',
    'public.sup_add_file(uuid, text, text, text, bigint, uuid)',
    'public.sup_event(uuid, text, text)',
    'public.sup_docs_ready(uuid)',
    'public.pa_submit_core(uuid, jsonb)',
    'public.pa_save_form_core(uuid, jsonb)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
