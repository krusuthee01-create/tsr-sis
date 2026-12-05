-- 0022: เร่งรายการสารบรรณ (saraban_list) — ผลเหมือน 0018 ทุกคอลัมน์
-- เดิมคอลัมน์ auto_close_on เรียก saraban_auto_close_on() ทีละเล่ม แต่ละครั้งตรวจสิทธิ์หนังสือใหม่ทั้งหมด (36 เล่ม ~124 ms)
-- signature เดิม · รันซ้ำได้ · ถ้ารัน 0017/0018 ซ้ำ ให้รันไฟล์นี้ตามอีกครั้ง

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
  if v_filter not in ('all', 'todo', 'unread', 'mine', 'active', 'assigned', 'archive', 'uncategorized') then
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
    -- วันจัดเก็บอัตโนมัติ: เงื่อนไขเดียวกับ saraban_auto_close_on() แต่คำนวณในคำสั่งเดียว (เดิมเรียกฟังก์ชันทีละเล่ม ~4 ms/เล่ม)
    case when b.status = 'assigned' and rc.n > 0 and rc.n = rc.n_read
      and not exists (select 1 from saraban_actions a where a.book_id = b.id and a.action = 'reopen')
      then greatest(rc.last_read, least(rc.last_read + 7, coalesce(b.due_date + 1, rc.last_read + 7))) end,
    count(*) over ()
  from saraban_books b
  left join staff h on h.id = b.current_holder
  left join saraban_recipients r on r.book_id = b.id and r.staff_id = v_me
  cross join lateral (
    select count(*)::int n, count(x.read_at)::int n_read, max((x.read_at at time zone 'Asia/Bangkok')::date) last_read
    from saraban_recipients x where x.book_id = b.id
  ) rc
  where b.deleted_at is null
    and (v_q is null
      or (coalesce(b.doc_no, '') || ' ' || b.subject || ' ' || b.from_org) ilike '%' || saraban_like_escape(v_q) || '%'
      or b.receive_no = v_no)
    and (v_filter = 'all'
      or (v_filter = 'unread' and r.staff_id is not null and r.read_at is null)
      or (v_filter = 'todo' and (b.current_holder = v_me or (r.staff_id is not null and r.read_at is null)))
      or (v_filter = 'mine' and b.created_by = v_me)
      or (v_filter = 'active' and b.status in ('registered', 'proposed'))
      or (v_filter = 'assigned' and b.status in ('assigned', 'endorsed'))
      or (v_filter = 'archive' and b.status = 'closed')
      or (v_filter = 'uncategorized' and b.category is null))
    and (p_year is null or b.year = p_year)
    and (p_month is null or extract(month from b.received_at at time zone 'Asia/Bangkok') = p_month)
    and (v_cat is null or coalesce(b.category, 'none') = v_cat)
  order by
    case when v_filter in ('archive', 'assigned') then b.received_at end desc,
    b.urgency desc, b.due_date asc nulls last, b.year desc, b.receive_no desc
  limit 50 offset greatest(coalesce(p_offset, 0), 0);
end $$;
