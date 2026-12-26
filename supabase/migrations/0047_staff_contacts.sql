-- ซ่อนเบอร์โทรครู: ย้ายจาก staff (บุคลากรทุกคนอ่านได้) ไป staff_contacts (เจ้าตัวและผู้ดูแลระบบเท่านั้น)
-- RLS ของ Postgres ซ่อนได้ทีละแถว ไม่ใช่ทีละคอลัมน์ จึงต้องแยกตาราง
-- staff.phone ยังคงอยู่เป็นทางรับข้อมูล: ฟอร์มและการนำเข้าที่เขียน staff.phone (รวมแอปรุ่นเดิมระหว่างอัปเดต)
-- ถูกย้ายไป staff_contacts ทันทีก่อนบันทึก staff.phone จึงว่างเสมอ และเบอร์ไม่ค้างในประวัติของ staff

create table if not exists public.staff_contacts (
  -- ชื่อ id (= รหัสครู) เพื่อให้ audit_trigger บันทึก record_key ได้
  id uuid primary key references public.staff (id) on delete cascade deferrable initially deferred,
  phone text check (phone is null or length(phone) <= 40),
  updated_at timestamptz not null default now()
);

alter table public.staff_contacts enable row level security;
drop policy if exists staff_contacts_read on public.staff_contacts;
create policy staff_contacts_read on public.staff_contacts for select to authenticated
  using ((select public.has_role('admin')) or id = (select public.my_staff_id()));
-- แก้ได้เฉพาะผู้ดูแลระบบ (เหมือนทะเบียนครูเดิม)
drop policy if exists staff_contacts_admin on public.staff_contacts;
create policy staff_contacts_admin on public.staff_contacts for all to authenticated
  using ((select public.has_role('admin'))) with check ((select public.has_role('admin')));
revoke all on public.staff_contacts from anon;

drop trigger if exists staff_contacts_audit on public.staff_contacts;
create trigger staff_contacts_audit after insert or update or delete on public.staff_contacts
  for each row execute function public.audit_trigger();
drop trigger if exists staff_contacts_touch on public.staff_contacts;
create trigger staff_contacts_touch before update on public.staff_contacts
  for each row execute function public.touch_updated_at();

-- ย้ายเบอร์ที่ส่งมากับ staff ไป staff_contacts แล้วล้าง staff.phone
-- ไม่ส่ง phone มา (แก้ช่องอื่น) = เบอร์เดิมไม่เปลี่ยน · ลบเบอร์ทำที่ staff_contacts
-- security definer: ผู้เขียน staff ได้มีเฉพาะผู้ดูแลระบบ (RLS staff_admin) และงานของระบบ
create or replace function public.staff_phone_to_contacts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.phone is not null then
    if btrim(new.phone) <> '' then
      insert into staff_contacts (id, phone) values (new.id, btrim(new.phone))
      on conflict (id) do update set phone = excluded.phone
        where staff_contacts.phone is distinct from excluded.phone;
    end if;
    new.phone := null;
  end if;
  return new;
end $$;
revoke all on function public.staff_phone_to_contacts() from public, anon, authenticated;

drop trigger if exists staff_phone_to_contacts on public.staff;
create trigger staff_phone_to_contacts before insert or update of phone on public.staff
  for each row execute function public.staff_phone_to_contacts();

-- ย้ายเบอร์ที่มีอยู่แล้ว (ทำครั้งเดียว ไม่ผ่านประวัติการแก้ไข)
alter table public.staff_contacts disable trigger staff_contacts_audit;
insert into public.staff_contacts (id, phone)
select id, btrim(phone) from public.staff where phone is not null and btrim(phone) <> ''
on conflict (id) do nothing;
-- FK เป็นแบบ deferred: ตรวจทันทีเพื่อไม่ให้มีงานค้างก่อน alter table (migration รันใน transaction เดียว)
set constraints staff_contacts_id_fkey immediate;
alter table public.staff_contacts enable trigger staff_contacts_audit;
alter table public.staff disable trigger user;
update public.staff set phone = null where phone is not null;
alter table public.staff enable trigger user;
