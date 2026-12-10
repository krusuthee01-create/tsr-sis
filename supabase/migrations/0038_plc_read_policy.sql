-- PLC: insert ... returning ของครูถูก RLS ปฏิเสธ เพราะ can_see_plc(id) ค้นแถวจากตาราง
-- ซึ่งคำสั่งเดียวกันยังมองไม่เห็นแถวใหม่ → ตรวจผู้บันทึกจากแถวโดยตรงก่อน
drop policy if exists plc_records_read on public.plc_records;
create policy plc_records_read on public.plc_records for select to authenticated
  using (created_by = public.my_staff_id() or public.can_see_plc(id));
