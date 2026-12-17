-- รูปโปรไฟล์ครู: เก็บไฟล์ใน Google Drive ของโรงเรียน (โฟลเดอร์ "รูปโปรไฟล์ครู") ตารางเก็บเฉพาะรหัสไฟล์
-- อ่านได้ตาม RLS เดิมของ staff (บุคลากรที่เข้าสู่ระบบ) · เปลี่ยนผ่าน set_staff_photo เท่านั้น (ครูเอง หรือผู้ดูแลระบบ)
-- การเปลี่ยนแปลงถูกบันทึกในประวัติการแก้ไขผ่าน trigger staff_audit เดิม

alter table public.staff
  add column if not exists photo_file_id text
    check (photo_file_id is null or photo_file_id ~ '^[A-Za-z0-9_-]{10,128}$'),
  add column if not exists photo_updated_at timestamptz;

-- ผู้ไม่ใช่ admin แก้แถว staff ตรง ๆ ไม่ได้อยู่แล้ว (policy staff_admin) — ฟังก์ชันนี้เปิดทางเฉพาะคอลัมน์รูป
-- คืนรหัสไฟล์เดิม (ถ้ามี) ให้เซิร์ฟเวอร์ย้ายไฟล์เดิมลงถังขยะของ Drive
create or replace function public.set_staff_photo(p_staff uuid, p_file text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
begin
  if p_staff is null then
    raise exception 'ไม่พบบุคลากร' using errcode = '22023';
  end if;
  if not (p_staff = my_staff_id() or has_role('admin')) then
    raise exception 'เปลี่ยนได้เฉพาะรูปของตนเอง หรือผู้ดูแลระบบ' using errcode = '42501';
  end if;
  if p_file is not null and p_file !~ '^[A-Za-z0-9_-]{10,128}$' then
    raise exception 'รหัสไฟล์ไม่ถูกต้อง' using errcode = '22023';
  end if;
  select photo_file_id into v_old from staff where id = p_staff for update;
  if not found then
    raise exception 'ไม่พบบุคลากร' using errcode = '22023';
  end if;
  update staff
     set photo_file_id = p_file,
         photo_updated_at = case when p_file is null then null else now() end
   where id = p_staff;
  return case when v_old is distinct from p_file then v_old end;
end $$;

revoke all on function public.set_staff_photo(uuid, text) from public, anon;
grant execute on function public.set_staff_photo(uuid, text) to authenticated;

-- my_profile: เพิ่ม photo_file_id (เหมือนเดิมทุกอย่างนอกจากนั้น)
create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'prefix', s.prefix, 'first_name', s.first_name, 'last_name', s.last_name,
    'roles', s.roles, 'approved', s.approved, 'active', s.active,
    'font_scale', s.font_scale, 'tour_done', s.tour_done, 'email', s.email,
    'saraban_role', s.saraban_role, 'work_group', s.work_group,
    'photo_file_id', s.photo_file_id,
    'has_admin', exists (select 1 from staff a where 'admin' = any(a.roles)),
    'homerooms', coalesce((
      select jsonb_agg(jsonb_build_object('classroom_id', c.id, 'grade', c.grade, 'room', c.room, 'year', c.year, 'kind', h.kind)
                       order by g.sort, c.room)
      from homeroom_assignments h
      join classrooms c on c.id = h.classroom_id
      join grade_levels g on g.code = c.grade
      where h.staff_id = s.id and c.year = (select current_year from school_settings where id = 1)
    ), '[]'::jsonb)
  )
  from staff s where s.user_id = auth.uid()
$$;
