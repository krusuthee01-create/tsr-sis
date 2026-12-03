-- =====================================================================
-- TSR-SIS: สารบรรณ — แฟ้มจัดเก็บหนังสือรับ
-- * กลุ่มงาน (หมวดแฟ้ม) ของหนังสือ: วิชาการ งบประมาณ บุคคล บริหารทั่วไป อื่น ๆ — ธุรการกำหนดตอนลงรับ แก้ได้ภายหลัง
-- * จัดเก็บ = สถานะ closed (ปิดเรื่องจากการเกษียนเดิมก็คือจัดเก็บ) บันทึกเวลา/ผู้จัดเก็บ
-- * จัดเก็บอัตโนมัติ: มอบผู้รับแล้ว อ่านครบทุกคน และ (อ่านครบมาแล้ว 7 วัน หรือเลยวันกำหนด) — งานกลางคืนเรียก
-- * ผอ./ธุรการ จัดเก็บเอง นำกลับมาดำเนินการ และกำหนดกลุ่มงานหลายเรื่องพร้อมกันได้
-- * Google Drive: ย้ายไฟล์ของหนังสือที่จัดเก็บแล้วไปโฟลเดอร์ แฟ้มจัดเก็บ/ปี/กลุ่มงาน (ย้าย ไม่คัดลอก — id ไฟล์เดิม)
--   คิวย้ายไฟล์อ่าน/เขียนได้เฉพาะ service_role
-- รันซ้ำได้
-- =====================================================================

alter table public.saraban_books add column if not exists category text;
alter table public.saraban_books add column if not exists closed_at timestamptz;
alter table public.saraban_books add column if not exists closed_by uuid references public.staff(id) on delete set null;
alter table public.saraban_books add column if not exists drive_archived_at timestamptz;   -- ไฟล์อยู่ในแฟ้มจัดเก็บบน Drive แล้ว
alter table public.saraban_books add column if not exists drive_sync_attempts int not null default 0;
alter table public.saraban_books drop constraint if exists saraban_books_category_check;
alter table public.saraban_books add constraint saraban_books_category_check
  check (category in ('academic', 'budget', 'personnel', 'general', 'other'));
create index if not exists saraban_books_closed_idx on public.saraban_books (status, year, received_at desc);

alter table public.saraban_actions drop constraint if exists saraban_actions_action_check;
alter table public.saraban_actions add constraint saraban_actions_action_check
  check (action in ('register', 'propose', 'endorse', 'forward', 'close', 'read', 'renumber', 'delete', 'upload', 'return',
                    'archive', 'reopen', 'categorize'));

-- หนังสือที่ปิดเรื่องไว้ก่อนแล้ว: เวลา/ผู้จัดเก็บจากการปิดเรื่องครั้งล่าสุด (กลุ่มงานคงว่างไว้ให้ธุรการกำหนดภายหลัง)
update public.saraban_books b set closed_at = x.created_at, closed_by = x.actor
from (
  select distinct on (a.book_id) a.book_id, a.created_at, a.actor
  from public.saraban_actions a where a.action in ('close', 'archive')
  order by a.book_id, a.id desc
) x
where x.book_id = b.id and b.status = 'closed' and b.closed_at is null;
update public.saraban_books set closed_at = updated_at where status = 'closed' and closed_at is null;

-- เปลี่ยนสถานะเข้า/ออกจากแฟ้ม: บันทึกเวลา/ผู้จัดเก็บ (งานอัตโนมัติ = ผู้จัดเก็บว่าง) และให้ย้ายไฟล์บน Drive ใหม่
create or replace function public.saraban_books_archive_trg() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'closed' and old.status <> 'closed' then
    new.closed_at := now();
    new.closed_by := my_staff_id();
    new.category := coalesce(new.category, 'other');
    new.drive_sync_attempts := 0;
  elsif new.status <> 'closed' and old.status = 'closed' then
    new.closed_at := null;
    new.closed_by := null;
    new.drive_sync_attempts := 0;
  end if;
  if new.deleted_at is not null and old.deleted_at is null then
    new.drive_sync_attempts := 0;
  end if;
  return new;
end $$;
drop trigger if exists saraban_books_archive on public.saraban_books;
create trigger saraban_books_archive before update on public.saraban_books
  for each row execute function public.saraban_books_archive_trg();

-- โฟลเดอร์แฟ้มจัดเก็บที่ระบบสร้างบน Drive (ผูกกับโฟลเดอร์หลัก เผื่อเชื่อมต่อบัญชีใหม่) — เฉพาะ service_role
create table if not exists public.saraban_drive_folders (
  root_id text not null,          -- saraban_drive_config.folder_id ตอนสร้าง
  path text not null,             -- 'archive' | 'archive/2569' | 'archive/2569/budget'
  folder_id text not null,
  created_at timestamptz not null default now(),
  primary key (root_id, path)
);
alter table public.saraban_drive_folders enable row level security;
revoke all on public.saraban_drive_folders from public, anon, authenticated;
grant select, insert, update, delete on public.saraban_drive_folders to service_role;

-- ---------- ลงรับ: รับกลุ่มงาน (ไม่บังคับที่ฐานข้อมูล — หน้าลงรับบังคับเลือก) ----------
create or replace function public.saraban_register(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := my_staff_id();
  v_year int := saraban_year();
  v_no int := nullif(p ->> 'receive_no', '')::int;
  v_subject text := nullif(btrim(p ->> 'subject'), '');
  v_from text := nullif(btrim(p ->> 'from_org'), '');
  v_urgency smallint := coalesce(nullif(p ->> 'urgency', '')::smallint, 0);
  v_doc_type text := coalesce(nullif(p ->> 'doc_type', ''), 'external');
  v_category text := nullif(p ->> 'category', '');
  v_id uuid;
begin
  if coalesce(saraban_role(), '') not in ('director', 'clerk') then
    raise exception 'ไม่มีสิทธิ์ลงรับหนังสือ';
  end if;
  if v_subject is null or v_from is null then
    raise exception 'กรุณากรอกเรื่องและหน่วยงานที่ส่ง';
  end if;
  if v_urgency not between 0 and 3 then
    raise exception 'ระดับความเร่งด่วนไม่ถูกต้อง';
  end if;
  if v_doc_type not in ('external', 'internal', 'stamped', 'order', 'announce', 'record') then
    raise exception 'ชนิดหนังสือไม่ถูกต้อง';
  end if;
  if v_category is not null and v_category not in ('academic', 'budget', 'personnel', 'general', 'other') then
    raise exception 'กลุ่มงานไม่ถูกต้อง';
  end if;

  if v_no is not null then
    if v_no < 1 then raise exception 'เลขรับต้องมากกว่า 0'; end if;
    -- upsert ตัวนับก่อน เพื่อล็อกแถวและเรียงลำดับกับการลงรับพร้อมกัน
    insert into saraban_counters (year, kind, last_no) values (v_year, 'in', v_no)
    on conflict (year, kind) do update set last_no = greatest(saraban_counters.last_no, excluded.last_no);
    if exists (select 1 from saraban_books where year = v_year and receive_no = v_no) then
      raise exception 'เลขรับ % มีแล้วในปี %', v_no, v_year;
    end if;
  else
    loop -- ข้ามเลขที่ถูกใช้ไปแล้ว (เช่น แก้เลขด้วยมือ)
      insert into saraban_counters (year, kind, last_no) values (v_year, 'in', 1)
      on conflict (year, kind) do update set last_no = saraban_counters.last_no + 1
      returning last_no into v_no;
      exit when not exists (select 1 from saraban_books where year = v_year and receive_no = v_no);
    end loop;
  end if;

  begin
    insert into saraban_books (year, receive_no, doc_no, doc_date, from_org, to_text, subject, urgency, secret,
      due_date, status, current_holder, created_by, doc_type, ref_text, detail, category)
    values (v_year, v_no, nullif(btrim(p ->> 'doc_no'), ''), nullif(p ->> 'doc_date', '')::date, v_from,
      nullif(btrim(p ->> 'to_text'), ''), v_subject, v_urgency, coalesce((p ->> 'secret')::boolean, false),
      nullif(p ->> 'due_date', '')::date, 'registered', v_me, v_me, v_doc_type,
      nullif(btrim(p ->> 'ref_text'), ''), nullif(btrim(p ->> 'detail'), ''), v_category)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'เลขรับ % มีแล้วในปี %', v_no, v_year;
  end;
  insert into saraban_actions (book_id, actor, action) values (v_id, v_me, 'register');
  return jsonb_build_object('id', v_id, 'year', v_year, 'receive_no', v_no);
end $$;

-- ---------- วันที่ระบบจะจัดเก็บอัตโนมัติ (null = ยังไม่เข้าเงื่อนไข) ----------
-- มอบผู้รับแล้ว อ่านครบทุกคน ไม่เคยถูกนำกลับมาดำเนินการ: วันที่อ่านครบ + 7 หรือวันถัดจากวันกำหนด แล้วแต่ถึงก่อน
create or replace function public.saraban_auto_close_on(p_book uuid) returns date
language sql stable security invoker set search_path = public as $$
  select case when r.n > 0 and r.n = r.n_read then
    greatest(r.last_read, least(r.last_read + 7, coalesce(b.due_date + 1, r.last_read + 7))) end
  from saraban_books b
  cross join lateral (
    select count(*) n, count(x.read_at) n_read, max((x.read_at at time zone 'Asia/Bangkok')::date) last_read
    from saraban_recipients x where x.book_id = b.id
  ) r
  where b.id = p_book and b.status = 'assigned' and b.deleted_at is null
    and not exists (select 1 from saraban_actions a where a.book_id = b.id and a.action = 'reopen')
$$;

-- ---------- ผอ./ธุรการ: กำหนดกลุ่มงาน (หลายเรื่องพร้อมกัน) ----------
create or replace function public.saraban_set_category(p_books uuid[], p_category text) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := my_staff_id();
  v_n int;
begin
  if coalesce(saraban_role(), '') not in ('director', 'clerk') then
    raise exception 'เฉพาะผู้อำนวยการหรือธุรการเท่านั้น';
  end if;
  if p_category is null or p_category not in ('academic', 'budget', 'personnel', 'general', 'other') then
    raise exception 'กลุ่มงานไม่ถูกต้อง';
  end if;
  if coalesce(cardinality(p_books), 0) = 0 then raise exception 'กรุณาเลือกหนังสือ'; end if;
  if cardinality(p_books) > 200 then raise exception 'เลือกได้ครั้งละไม่เกิน 200 เรื่อง'; end if;
  with u as (
    update saraban_books b set category = p_category,
      -- อยู่ในแฟ้มแล้ว: ย้ายไฟล์ไปโฟลเดอร์กลุ่มงานใหม่
      drive_archived_at = case when b.status = 'closed' then null else b.drive_archived_at end,
      drive_sync_attempts = 0
    where b.id = any(p_books) and b.deleted_at is null and b.category is distinct from p_category
    returning b.id
  )
  insert into saraban_actions (book_id, actor, action, note)
  select u.id, v_me, 'categorize', p_category from u;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------- ผอ./ธุรการ: จัดเก็บเข้าแฟ้ม (หลายเรื่องพร้อมกัน) ----------
create or replace function public.saraban_archive(p_books uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := my_staff_id();
  v_n int;
begin
  if coalesce(saraban_role(), '') not in ('director', 'clerk') then
    raise exception 'เฉพาะผู้อำนวยการหรือธุรการเท่านั้น';
  end if;
  if coalesce(cardinality(p_books), 0) = 0 then raise exception 'กรุณาเลือกหนังสือ'; end if;
  if cardinality(p_books) > 200 then raise exception 'เลือกได้ครั้งละไม่เกิน 200 เรื่อง'; end if;
  with u as (
    update saraban_books b set status = 'closed', current_holder = null
    where b.id = any(p_books) and b.deleted_at is null and b.status <> 'closed'
    returning b.id
  )
  insert into saraban_actions (book_id, actor, action)
  select u.id, v_me, 'archive' from u;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------- ผอ./ธุรการ: นำกลับมาดำเนินการ ----------
-- มีผู้รับแล้ว → กลับไปขั้นมอบผู้รับ (ไม่จัดเก็บอัตโนมัติอีก) · ยังไม่มี → กลับไปขั้นลงรับ ผู้ถือ = ผู้กด
create or replace function public.saraban_reopen(p_book uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := my_staff_id();
  v_has_recipients boolean;
begin
  if coalesce(saraban_role(), '') not in ('director', 'clerk') then
    raise exception 'เฉพาะผู้อำนวยการหรือธุรการเท่านั้น';
  end if;
  if not exists (select 1 from saraban_books where id = p_book and deleted_at is null and status = 'closed') then
    raise exception 'หนังสือนี้ไม่ได้อยู่ในแฟ้มจัดเก็บ';
  end if;
  v_has_recipients := exists (select 1 from saraban_recipients where book_id = p_book);
  update saraban_books set
    status = case when v_has_recipients then 'assigned' else 'registered' end,
    current_holder = case when v_has_recipients then null else v_me end
  where id = p_book;
  insert into saraban_actions (book_id, actor, action, note)
  values (p_book, v_me, 'reopen', nullif(left(btrim(coalesce(p_note, '')), 1000), ''));
end $$;

-- ---------- แนะนำกลุ่มงานจากหนังสือครั้งก่อนของหน่วยงานเดียวกัน ----------
create or replace function public.saraban_org_category(p_from_org text) returns text
language sql stable security invoker set search_path = public as $$
  select b.category from saraban_books b
  where b.deleted_at is null and b.category is not null and b.category <> 'other'
    and lower(btrim(b.from_org)) = lower(btrim(p_from_org))
  order by b.received_at desc
  limit 1
$$;

-- ---------- จำนวนในแฟ้มจัดเก็บ แยกกลุ่มงาน ('none' = ยังไม่กำหนด) ----------
create or replace function public.saraban_archive_counts(p_year int default null, p_month int default null)
returns table(category text, n bigint)
language sql stable security invoker set search_path = public as $$
  select coalesce(b.category, 'none'), count(*)
  from saraban_books b
  where b.deleted_at is null and b.status = 'closed'
    and (p_year is null or b.year = p_year)
    and (p_month is null or extract(month from b.received_at at time zone 'Asia/Bangkok') = p_month)
  group by 1
$$;

create or replace function public.saraban_archive_years() returns setof int
language sql stable security invoker set search_path = public as $$
  select distinct b.year from saraban_books b where b.deleted_at is null and b.status = 'closed' order by 1 desc
$$;

-- ---------- รายการหนังสือ: เพิ่มตัวกรอง กำลังดำเนินการ / แฟ้มจัดเก็บ / ยังไม่กำหนดกลุ่มงาน ----------
-- ชื่อใหม่ (saraban_inbox เดิมคงไว้ ให้แอปรุ่นก่อนใช้ได้ระหว่างรอ deploy)
create or replace function public.saraban_list(p_q text default null, p_filter text default 'all', p_offset int default 0,
  p_year int default null, p_month int default null, p_category text default null)
returns table(id uuid, year int, receive_no int, doc_no text, subject text, from_org text, urgency smallint,
  secret boolean, due_date date, status text, received_at timestamptz, holder_name text, unread boolean,
  category text, closed_at timestamptz, recipient_count int, read_count int, auto_close_on date, total bigint)
language plpgsql stable security invoker set search_path = public as $$
declare
  v_me uuid := my_staff_id();
  v_q text := nullif(btrim(p_q), '');
  v_no int := case when v_q ~ '^[0-9]{1,9}$' then v_q::int end; -- คำค้นที่เป็นตัวเลขตรงกับเลขรับด้วย
  v_filter text := coalesce(p_filter, 'all');
  v_cat text := nullif(p_category, '');
begin
  if v_filter not in ('all', 'todo', 'unread', 'mine', 'active', 'archive', 'uncategorized') then
    raise exception 'ตัวกรองไม่ถูกต้อง: %', p_filter;
  end if;
  if v_cat is not null and v_cat not in ('academic', 'budget', 'personnel', 'general', 'other', 'none') then
    raise exception 'กลุ่มงานไม่ถูกต้อง: %', p_category;
  end if;
  return query
  select b.id, b.year, b.receive_no, b.doc_no, b.subject, b.from_org, b.urgency, b.secret, b.due_date, b.status,
    b.received_at,
    case when h.id is not null then concat_ws(' ', h.prefix, h.first_name, nullif(h.last_name, '')) end,
    (r.staff_id is not null and r.read_at is null),
    b.category, b.closed_at, rc.n, rc.n_read,
    case when b.status = 'assigned' then saraban_auto_close_on(b.id) end,
    count(*) over ()
  from saraban_books b
  left join staff h on h.id = b.current_holder
  left join saraban_recipients r on r.book_id = b.id and r.staff_id = v_me
  cross join lateral (
    select count(*)::int n, count(x.read_at)::int n_read from saraban_recipients x where x.book_id = b.id
  ) rc
  where b.deleted_at is null
    and (v_q is null
      or (coalesce(b.doc_no, '') || ' ' || b.subject || ' ' || b.from_org) ilike '%' || saraban_like_escape(v_q) || '%'
      or b.receive_no = v_no)
    and (v_filter = 'all'
      or (v_filter = 'unread' and r.staff_id is not null and r.read_at is null)
      or (v_filter = 'todo' and (b.current_holder = v_me or (r.staff_id is not null and r.read_at is null)))
      or (v_filter = 'mine' and b.created_by = v_me)
      or (v_filter = 'active' and b.status <> 'closed')
      or (v_filter = 'archive' and b.status = 'closed')
      or (v_filter = 'uncategorized' and b.category is null))
    and (p_year is null or b.year = p_year)
    and (p_month is null or extract(month from b.received_at at time zone 'Asia/Bangkok') = p_month)
    and (v_cat is null or coalesce(b.category, 'none') = v_cat)
  order by
    case when v_filter = 'archive' then b.received_at end desc,
    b.urgency desc, b.due_date asc nulls last, b.year desc, b.receive_no desc
  limit 50 offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- ---------- งานกลางคืน (service_role) ----------
-- จัดเก็บอัตโนมัติ: คืนจำนวนที่จัดเก็บ
create or replace function public.saraban_auto_close() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  with c as (
    select b.id from saraban_books b
    where b.status = 'assigned' and b.deleted_at is null
      and saraban_auto_close_on(b.id) <= today_th()
    for update
  ), u as (
    update saraban_books b set status = 'closed', current_holder = null
    from c where b.id = c.id and b.status = 'assigned'
    returning b.id
  )
  insert into saraban_actions (book_id, actor, action, note)
  select u.id, null, 'archive', 'จัดเก็บอัตโนมัติ (ผู้รับอ่านครบแล้ว)' from u;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- หนังสือที่ต้องย้ายไฟล์บน Drive: เข้าแฟ้ม (จัดเก็บแล้ว ยังไม่ย้าย) หรือออกจากแฟ้ม (นำกลับ/ลบ)
-- ลองไม่เกิน 5 ครั้ง (นับใหม่เมื่อสถานะ/กลุ่มงานเปลี่ยน)
create or replace function public.saraban_drive_sync_queue(p_limit int default 50)
returns table(book_id uuid, year int, receive_no int, category text, to_archive boolean, files jsonb)
language sql stable security definer set search_path = public as $$
  select b.id, b.year, b.receive_no, coalesce(b.category, 'other'),
    (b.status = 'closed' and b.deleted_at is null),
    coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'drive_file_id', f.drive_file_id, 'name', f.name, 'kind', f.kind)
                               order by f.kind, f.version)
              from saraban_files f where f.book_id = b.id), '[]'::jsonb)
  from saraban_books b
  where (b.status = 'closed' and b.deleted_at is null) <> (b.drive_archived_at is not null)
    and b.drive_sync_attempts < 5
  order by b.closed_at nulls last, b.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

-- ผลการย้าย: สำเร็จ → บันทึกสถานะใหม่ · ไม่สำเร็จ → นับครั้ง (ลองใหม่คืนถัดไป)
create or replace function public.saraban_drive_mark(p_book uuid, p_archived boolean, p_ok boolean default true) returns void
language sql security definer set search_path = public as $$
  update saraban_books set
    drive_archived_at = case when not p_ok then drive_archived_at when p_archived then now() else null end,
    drive_sync_attempts = case when p_ok then 0 else drive_sync_attempts + 1 end
  where id = p_book
$$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.saraban_add_file(uuid, text, text, text, bigint, uuid) from public, anon, authenticated;
revoke execute on function public.saraban_due_reminders() from public, anon, authenticated;
revoke execute on function public.saraban_out_add_file(uuid, text, text, bigint, uuid) from public, anon, authenticated;
revoke execute on function public.saraban_auto_close() from public, anon, authenticated;
revoke execute on function public.saraban_drive_sync_queue(int) from public, anon, authenticated;
revoke execute on function public.saraban_drive_mark(uuid, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.saraban_books_archive_trg() from public, anon, authenticated;
grant execute on function public.saraban_add_file(uuid, text, text, text, bigint, uuid) to service_role;
grant execute on function public.saraban_due_reminders() to service_role;
grant execute on function public.saraban_out_add_file(uuid, text, text, bigint, uuid) to service_role;
grant execute on function public.saraban_auto_close() to service_role;
grant execute on function public.saraban_drive_sync_queue(int) to service_role;
grant execute on function public.saraban_drive_mark(uuid, boolean, boolean) to service_role;
