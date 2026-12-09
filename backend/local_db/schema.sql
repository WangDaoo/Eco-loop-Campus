create extension if not exists pgcrypto;

create table if not exists users (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  email text not null unique,
  password_hash text,
  role text not null default 'student' check (role in ('student', 'teacher', 'volunteer', 'admin')),
  "group" text,
  points integer not null default 0,
  status text not null default 'active' check (status in ('active', 'locked', 'pending', 'rejected')),
  avatar_key text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists avatar_presets (
  key text primary key,
  label text not null,
  image_url text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists bins (
  id text primary key,
  name text not null,
  bin_group text not null,
  location text not null,
  building text,
  floor text,
  qr_code text not null unique,
  status text not null default 'active' check (status in ('active', 'full', 'maintenance', 'closed')),
  capacity integer not null default 0 check (capacity between 0 and 100),
  latitude double precision,
  longitude double precision,
  map_x double precision check (map_x is null or (map_x between 0 and 100)),
  map_y double precision check (map_y is null or (map_y between 0 and 100)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists waste_types (
  id text primary key,
  name text not null,
  unit text not null default 'item',
  point_per_unit integer not null default 0 check (point_per_unit >= 0),
  recycle_method text not null default '',
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists predictions (
  id text primary key,
  class text not null,
  confidence double precision not null default 0 check (confidence between 0 and 1),
  source text not null default 'upload' check (source in ('upload', 'camera', 'mobile')),
  timestamp timestamptz not null default now(),
  bin_group text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  user_id text references users(id) on delete set null,
  bin_id text references bins(id) on delete set null,
  image_name text,
  image_url text,
  thumbnail_url text,
  corrected_class text,
  corrected_waste_type_id text references waste_types(id) on delete set null
);

create table if not exists point_rules (
  id text primary key,
  label text not null,
  class_keys text[] not null default '{}',
  bin_group text not null,
  points integer not null default 0 check (points >= 0),
  enabled boolean not null default true
);

create table if not exists feedback (
  id text primary key,
  user_id text references users(id) on delete set null,
  user_name text not null,
  category text not null,
  message text not null,
  status text not null default 'unread' check (status in ('unread', 'in_progress', 'resolved', 'rejected')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  bin_id text references bins(id) on delete set null,
  admin_note text not null default '',
  resolved_at timestamptz,
  timestamp timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists settings (
  id text primary key,
  threshold double precision not null default 0.65 check (threshold between 0 and 1),
  model_name text not null default 'MobileNetV2',
  class_count integer not null default 10,
  updated_at timestamptz not null default now()
);

create table if not exists reward_categories (
  id text primary key,
  name text not null,
  description text not null default '',
  status text not null default 'active' check (status in ('active', 'inactive')),
  color text not null default '#2F8F5B',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists point_history (
  id bigint generated always as identity primary key,
  prediction_id text references predictions(id) on delete cascade,
  submission_id text,
  user_id text references users(id) on delete set null,
  bin_id text references bins(id) on delete set null,
  class text not null,
  bin_group text not null,
  action text not null,
  points integer not null default 0,
  timestamp timestamptz not null default now(),
  created_at timestamptz not null default now(),
  admin_note text not null default '',
  source text not null default 'manual_adjustment',
  description text not null default '',
  status text not null default 'confirmed'
);

alter table point_history add column if not exists reference_type text not null default '';
alter table point_history add column if not exists reference_id text not null default '';

create table if not exists rewards (
  id text primary key,
  title text not null,
  description text not null default '',
  category_id text references reward_categories(id) on delete set null,
  category_name text not null default '',
  cost_points integer not null default 0 check (cost_points >= 0),
  status text not null default 'active' check (status in ('active', 'inactive')),
  color text not null default '#2F8F5B',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists faculties (
  code text primary key,
  name text not null unique,
  status text not null default 'active' check (status in ('active', 'inactive')),
  sort_order integer not null unique check (sort_order > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into faculties (code, name, status, sort_order) values
  ('mechanical-engineering', 'Khoa Cơ khí', 'active', 1),
  ('automotive-engineering', 'Khoa Cơ khí động lực', 'active', 2),
  ('electrical-electronics', 'Khoa Điện – Điện tử', 'active', 3),
  ('information-technology', 'Khoa Công nghệ thông tin', 'active', 4),
  ('garment-fashion', 'Khoa Công nghệ May và Thời trang', 'active', 5),
  ('chemical-environmental', 'Khoa Công nghệ Hóa học và Môi trường', 'active', 6),
  ('economics', 'Khoa Kinh tế', 'active', 7),
  ('foreign-languages', 'Khoa Ngoại ngữ', 'active', 8),
  ('technical-education', 'Khoa Sư phạm Kỹ thuật', 'active', 9),
  ('basic-sciences', 'Khoa Khoa học cơ bản', 'active', 10),
  ('political-theory', 'Khoa Lý luận chính trị', 'active', 11)
on conflict (code) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  updated_at = now();

alter table users add column if not exists student_code text;
alter table users add column if not exists faculty_code text references faculties(code) on delete restrict;
alter table users add column if not exists phone_number text;
create unique index if not exists idx_users_student_code_ci
  on users (lower(student_code)) where student_code is not null;

alter table predictions add column if not exists corrected_class text;
alter table predictions add column if not exists corrected_waste_type_id text references waste_types(id) on delete set null;

update users u
set "group" = f.name,
    updated_at = now()
from faculties f
where u.faculty_code = f.code
  and coalesce(u."group", '') is distinct from f.name;

alter table rewards add column if not exists stock integer check (stock is null or stock >= 0);

alter table rewards add column if not exists category_id text references reward_categories(id) on delete set null;
alter table rewards add column if not exists category_name text not null default '';

create table if not exists missions (
  id text primary key,
  title text not null,
  description text not null default '',
  target integer not null default 1 check (target > 0),
  reward_points integer not null default 0 check (reward_points >= 0),
  action_label text not null default 'Tiếp tục',
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists user_missions (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references users(id) on delete cascade,
  mission_id text not null references missions(id) on delete cascade,
  current integer not null default 0 check (current >= 0),
  completed boolean not null default false,
  status text not null default 'active' check (status in ('active', 'inactive')),
  updated_at timestamptz not null default now(),
  unique (user_id, mission_id)
);

alter table user_missions drop constraint if exists user_missions_status_check;
alter table user_missions
  add constraint user_missions_status_check
  check (status in ('active', 'inactive', 'completed'));

create table if not exists mission_events (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references users(id) on delete cascade,
  mission_id text not null references missions(id) on delete cascade,
  event_type text not null,
  event_id text not null,
  increment integer not null default 1 check (increment > 0),
  created_at timestamptz not null default now(),
  unique (user_id, mission_id, event_type, event_id)
);

create table if not exists reward_redemptions (
  id text primary key,
  user_id text references users(id) on delete set null,
  reward_id text references rewards(id) on delete set null,
  reward_label text not null,
  cost_points integer not null default 0 check (cost_points >= 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'fulfilled', 'expired', 'scanned', 'cancelled')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  admin_note text not null default ''
);

create table if not exists reward_redemption_batches (
  id text primary key,
  student_id text not null references users(id) on delete cascade,
  qr_token text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  total_cost_points integer not null default 0 check (total_cost_points >= 0),
  status text not null default 'pending' check (status in ('pending', 'scanned', 'fulfilled', 'expired', 'rejected', 'cancelled')),
  scanned_by text references users(id) on delete set null,
  scanned_at timestamptz,
  fulfilled_at timestamptz,
  updated_at timestamptz not null default now()
);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_batches' and column_name = 'user_id'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_batches' and column_name = 'student_id'
  ) then
    alter table reward_redemption_batches rename column user_id to student_id;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_batches' and column_name = 'expired_at'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_batches' and column_name = 'expires_at'
  ) then
    alter table reward_redemption_batches rename column expired_at to expires_at;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_batches' and column_name = 'redeemed_by'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_batches' and column_name = 'scanned_by'
  ) then
    alter table reward_redemption_batches rename column redeemed_by to scanned_by;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_batches' and column_name = 'redeemed_at'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_batches' and column_name = 'scanned_at'
  ) then
    alter table reward_redemption_batches rename column redeemed_at to scanned_at;
  end if;
end;
$$;

alter table reward_redemption_batches add column if not exists student_id text;
alter table reward_redemption_batches add column if not exists qr_token text;
alter table reward_redemption_batches add column if not exists created_at timestamptz not null default now();
alter table reward_redemption_batches add column if not exists expires_at timestamptz not null default now();
alter table reward_redemption_batches add column if not exists total_cost_points integer not null default 0;
alter table reward_redemption_batches add column if not exists status text not null default 'pending';
alter table reward_redemption_batches add column if not exists scanned_by text;
alter table reward_redemption_batches add column if not exists scanned_at timestamptz;
alter table reward_redemption_batches add column if not exists fulfilled_at timestamptz;
alter table reward_redemption_batches add column if not exists updated_at timestamptz not null default now();

alter table reward_redemption_batches
  drop constraint if exists reward_redemption_batches_status_check;
update reward_redemption_batches
set status = 'pending'
where status = 'created';
update reward_redemption_batches
set status = 'fulfilled'
where status = 'redeemed';
update reward_redemption_batches
set status = 'fulfilled',
    fulfilled_at = coalesce(fulfilled_at, scanned_at, updated_at)
where status = 'scanned';
update reward_redemption_batches
set status = 'cancelled'
where status = 'rejected';
alter table reward_redemption_batches
  alter column status set default 'pending';
alter table reward_redemption_batches
  add constraint reward_redemption_batches_status_check
  check (status in ('pending','fulfilled','expired','cancelled','suspended','revoked','partially_returned','returned'));
alter table reward_redemption_batches
  drop constraint if exists reward_redemption_batches_total_cost_points_check;
alter table reward_redemption_batches
  add constraint reward_redemption_batches_total_cost_points_check
  check (total_cost_points >= 0);

alter table missions add column if not exists event_type text not null default 'submission_confirmed';
alter table missions add column if not exists filter_waste_type_id text references waste_types(id) on delete set null;

create table if not exists reward_redemption_items (
  id text primary key,
  batch_id text not null references reward_redemption_batches(id) on delete cascade,
  reward_id text references rewards(id) on delete set null,
  reward_title text not null,
  quantity integer not null check (quantity > 0),
  points_each integer not null check (points_each >= 0),
  points_total integer not null check (points_total >= 0)
);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_items' and column_name = 'reward_label'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_items' and column_name = 'reward_title'
  ) then
    alter table reward_redemption_items rename column reward_label to reward_title;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_items' and column_name = 'unit_cost_points'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_items' and column_name = 'points_each'
  ) then
    alter table reward_redemption_items rename column unit_cost_points to points_each;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_items' and column_name = 'line_cost_points'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'reward_redemption_items' and column_name = 'points_total'
  ) then
    alter table reward_redemption_items rename column line_cost_points to points_total;
  end if;
end;
$$;

alter table reward_redemption_items drop constraint if exists reward_redemption_items_reward_id_fkey;
alter table reward_redemption_items alter column reward_id drop not null;
alter table reward_redemption_items
  add constraint reward_redemption_items_reward_id_fkey
  foreign key (reward_id) references rewards(id) on delete set null;

update reward_redemption_batches b
set total_cost_points = coalesce(i.total_points, 0)
from (
  select batch_id, sum(points_total)::integer as total_points
  from reward_redemption_items
  group by batch_id
) i
where i.batch_id = b.id
  and b.total_cost_points is distinct from coalesce(i.total_points, 0);

drop index if exists idx_active_reward_batch_per_student;
create unique index idx_active_reward_batch_per_student
  on reward_redemption_batches(student_id)
  where status = 'pending';
create index if not exists idx_reward_batch_qr_token on reward_redemption_batches(qr_token);

create table if not exists recycling_submissions (
  id text primary key default gen_random_uuid()::text,
  user_id text references users(id) on delete set null,
  bin_id text references bins(id) on delete set null,
  waste_type_id text references waste_types(id) on delete set null,
  prediction_id text references predictions(id) on delete set null,
  corrected_class text,
  corrected_waste_type_id text references waste_types(id) on delete set null,
  quantity numeric not null default 0 check (quantity > 0),
  unit text not null default 'item',
  qr_token text not null unique,
  qr_signature text,
  status text not null default 'CREATED' check (status in ('CREATED', 'QR_SCANNED', 'POINT_CONFIRMED', 'REJECTED', 'PENDING_REVIEW', 'EXPIRED')),
  created_at timestamptz not null default now(),
  expired_at timestamptz not null,
  verified_by text references users(id) on delete set null,
  verified_at timestamptz,
  actual_quantity numeric,
  volunteer_note text
);

alter table recycling_submissions add column if not exists prediction_id text references predictions(id) on delete set null;
alter table recycling_submissions add column if not exists corrected_class text;
alter table recycling_submissions add column if not exists corrected_waste_type_id text references waste_types(id) on delete set null;

alter table point_history drop constraint if exists point_history_submission_id_fkey;

alter table point_history
  add constraint point_history_submission_id_fkey
  foreign key (submission_id) references recycling_submissions(id) on delete cascade;

create table if not exists qr_scan_logs (
  id text primary key default gen_random_uuid()::text,
  qr_token text not null,
  scanned_by text references users(id) on delete set null,
  station_id text references bins(id) on delete set null,
  scanned_at timestamptz not null default now(),
  result text not null check (result in ('SUCCESS', 'EXPIRED', 'ALREADY_USED', 'INVALID_TOKEN', 'WRONG_STATION')),
  note text not null default ''
);

create table if not exists proof_images (
  id text primary key default gen_random_uuid()::text,
  submission_id text references recycling_submissions(id) on delete cascade,
  image_url text not null,
  image_hash text,
  captured_at timestamptz not null default now(),
  verification_code text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  note text not null default ''
);

create table if not exists bin_collections (
  id text primary key default gen_random_uuid()::text,
  bin_id text not null references bins(id) on delete cascade,
  collected_by text references users(id) on delete set null,
  collected_at timestamptz not null default now(),
  note text not null default ''
);

create table if not exists ai_training_samples (
  id text primary key,
  prediction_id text references predictions(id) on delete set null,
  submission_id text references recycling_submissions(id) on delete set null,
  proof_id text references proof_images(id) on delete set null,
  original_class text not null default '',
  corrected_class text not null,
  corrected_waste_type_id text references waste_types(id) on delete set null,
  corrected_by text references users(id) on delete set null,
  corrected_at timestamptz not null default now(),
  note text not null default '',
  annotation_status text not null default 'reviewed' check (annotation_status in ('pending', 'reviewed', 'exported', 'rejected')),
  image_path text not null,
  exported_at timestamptz,
  export_class text not null default ''
);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_name = 'ai_training_samples' and column_name = 'proof_image_id'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'ai_training_samples' and column_name = 'proof_id'
  ) then
    alter table ai_training_samples rename column proof_image_id to proof_id;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_name = 'ai_training_samples' and column_name = 'stored_path'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'ai_training_samples' and column_name = 'image_path'
  ) then
    alter table ai_training_samples rename column stored_path to image_path;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_name = 'ai_training_samples' and column_name = 'created_at'
  ) and not exists (
    select 1 from information_schema.columns
    where table_name = 'ai_training_samples' and column_name = 'corrected_at'
  ) then
    alter table ai_training_samples rename column created_at to corrected_at;
  end if;
end;
$$;

alter table ai_training_samples add column if not exists corrected_at timestamptz not null default now();
alter table ai_training_samples add column if not exists note text not null default '';
alter table ai_training_samples add column if not exists annotation_status text not null default 'reviewed';
alter table ai_training_samples add column if not exists exported_at timestamptz;
alter table ai_training_samples add column if not exists export_class text not null default '';
update ai_training_samples
set annotation_status = 'exported',
    exported_at = coalesce(exported_at, corrected_at),
    export_class = coalesce(nullif(export_class, ''), corrected_class)
where coalesce(image_path, '') <> '';

create index if not exists idx_ai_training_samples_status on ai_training_samples(annotation_status);

create or replace function ai_training_class_for_waste(
  p_waste_type_id text,
  p_waste_name text default ''
)
returns text
language plpgsql
immutable
as $$
declare
  v_text text := lower(coalesce(p_waste_type_id, '') || ' ' || coalesce(p_waste_name, ''));
begin
  if v_text like '%battery%' or v_text like '%pin%' then return 'battery'; end if;
  if v_text like '%biological%' or v_text like '%organic%' or v_text like '%huu_co%' or v_text like '%hữu cơ%' then return 'biological'; end if;
  if v_text like '%cardboard%' or v_text like '%carton%' then return 'cardboard'; end if;
  if v_text like '%clothes%' or v_text like '%vai%' or v_text like '%vải%' or v_text like '%quan_ao%' then return 'clothes'; end if;
  if v_text like '%glass%' or v_text like '%thuy_tinh%' or v_text like '%thủy tinh%' then return 'glass'; end if;
  if v_text like '%metal%' or v_text like '%kim_loai%' or v_text like '%kim loại%' then return 'metal'; end if;
  if v_text like '%paper%' or v_text like '%giay%' or v_text like '%giấy%' then return 'paper'; end if;
  if v_text like '%plastic%' or v_text like '%nhua%' or v_text like '%nhựa%' then return 'plastic'; end if;
  if v_text like '%shoes%' or v_text like '%giay_dep%' or v_text like '%giày dép%' then return 'shoes'; end if;
  return 'trash';
end;
$$;

create or replace function create_reward_redemption_batch(
  p_student_id text,
  p_items jsonb,
  p_ttl_minutes integer default 15
)
returns jsonb
language plpgsql
as $$
declare
  v_batch_id text := gen_random_uuid()::text;
  v_token text := 'ECL-REWARD-' || replace(gen_random_uuid()::text, '-', '');
  v_item jsonb;
  v_reward rewards%rowtype;
  v_quantity integer;
  v_total integer := 0;
  v_expires_at timestamptz := now() + make_interval(mins => greatest(1, p_ttl_minutes));
begin
  if not exists (select 1 from users where id = p_student_id and role = 'student' and status = 'active') then
    raise exception 'INVALID_STUDENT';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'REWARD_ITEMS_REQUIRED';
  end if;
  update reward_redemption_batches
  set status = 'expired', updated_at = now()
  where student_id = p_student_id
    and status = 'pending'
    and expires_at <= now();
  if exists (select 1 from reward_redemption_batches where student_id = p_student_id and status = 'pending' and expires_at > now()) then
    raise exception 'ACTIVE_REWARD_BATCH_EXISTS';
  end if;

  insert into reward_redemption_batches (id, student_id, qr_token, expires_at)
  values (v_batch_id, p_student_id, v_token, v_expires_at);

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    select * into v_reward from rewards where id = v_item->>'rewardId' and status = 'active' for update;
    if not found then raise exception 'REWARD_NOT_FOUND'; end if;
    if exists (select 1 from reward_redemption_items where batch_id = v_batch_id and reward_id = v_reward.id) then
      raise exception 'DUPLICATE_REWARD_ITEM';
    end if;
    if not (v_item ? 'quantity')
       or jsonb_typeof(v_item->'quantity') <> 'number'
       or (v_item->>'quantity') !~ '^[1-9][0-9]*$' then
      raise exception 'INVALID_REWARD_QUANTITY';
    end if;
    begin
      v_quantity := (v_item->>'quantity')::integer;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'INVALID_REWARD_QUANTITY';
    end;
    if v_quantity <= 0 then raise exception 'INVALID_REWARD_QUANTITY'; end if;
    if v_reward.stock is not null and v_reward.stock < v_quantity then raise exception 'REWARD_OUT_OF_STOCK'; end if;
    insert into reward_redemption_items (id, batch_id, reward_id, reward_title, quantity, points_each, points_total)
    values (gen_random_uuid()::text, v_batch_id, v_reward.id, v_reward.title, v_quantity, v_reward.cost_points, v_quantity * v_reward.cost_points);
    v_total := v_total + v_quantity * v_reward.cost_points;
  end loop;
  if v_total <= 0 then raise exception 'REWARD_TOTAL_INVALID'; end if;
  update reward_redemption_batches
  set total_cost_points = v_total,
      updated_at = now()
  where id = v_batch_id;
  return jsonb_build_object('id', v_batch_id, 'studentId', p_student_id, 'qrToken', v_token, 'status', 'pending', 'totalPoints', v_total, 'expiresAt', v_expires_at);
exception when others then
  raise;
end;
$$;

create or replace function scan_reward_redemption_batch(
  p_qr_token text,
  p_actor_id text
)
returns jsonb
language plpgsql
as $$
declare
  v_batch reward_redemption_batches%rowtype;
  v_item record;
  v_points integer := 0;
  v_balance integer;
begin
  if not exists (select 1 from users where id = p_actor_id and ((role = 'volunteer' and status = 'active') or (role = 'admin' and status = 'active'))) then
    raise exception 'INVALID_REDEMPTION_ACTOR';
  end if;
  select * into v_batch from reward_redemption_batches where qr_token = p_qr_token for update;
  if not found then raise exception 'REWARD_BATCH_NOT_FOUND'; end if;
  if v_batch.status <> 'pending' then raise exception 'REWARD_BATCH_ALREADY_PROCESSED'; end if;
  if v_batch.expires_at <= now() then
    update reward_redemption_batches set status = 'expired', updated_at = now() where id = v_batch.id;
    return jsonb_build_object('error', 'REWARD_BATCH_EXPIRED', 'id', v_batch.id, 'status', 'expired');
  end if;
  if p_actor_id=v_batch.student_id then raise exception 'SELF_REDEMPTION_FORBIDDEN'; end if;
  select points into v_balance from users where id = v_batch.student_id and role='student' and status='active' for update;
  if not found then raise exception 'INVALID_REWARD_RECIPIENT'; end if;
  for v_item in
    select i.*, r.stock as current_stock
    from reward_redemption_items i
    join rewards r on r.id = i.reward_id
    where i.batch_id = v_batch.id
    order by i.reward_id
    for update of r
  loop
    if v_item.current_stock is not null and v_item.current_stock < v_item.quantity then
      raise exception 'REWARD_OUT_OF_STOCK';
    end if;
    v_points := v_points + v_item.points_total;
  end loop;
  if v_balance < v_points then raise exception 'INSUFFICIENT_POINTS'; end if;
  update users set points = points - v_points, updated_at = now() where id = v_batch.student_id;
  perform set_config('ecoloop.stock_kind','redemption',true);
  perform set_config('ecoloop.stock_reference',v_batch.id,true);
  update rewards r set stock = case when r.stock is null then null else r.stock - i.quantity end, updated_at = now()
  from reward_redemption_items i where i.batch_id = v_batch.id and r.id = i.reward_id;
  update reward_redemption_batches
  set status = 'fulfilled', scanned_by = p_actor_id, scanned_at = now(),
      fulfilled_at = now(), updated_at = now()
  where id = v_batch.id;
  insert into point_history (user_id, class, bin_group, action, points, source, description, status, reference_type, reference_id)
  values (v_batch.student_id, 'reward', 'Đổi thưởng', 'Đổi phần thưởng', -v_points, 'reward_redemption', 'Trừ điểm khi xác nhận đổi thưởng', 'confirmed', 'reward_redemption_batch', v_batch.id);
  return jsonb_build_object('id', v_batch.id, 'status', 'fulfilled', 'pointsSpent', v_points, 'studentId', v_batch.student_id);
end;
$$;

create or replace function finalize_reward_redemption_batch(
  p_batch_id text,
  p_actor_id text,
  p_status text,
  p_note text default ''
)
returns jsonb
language plpgsql
as $$
declare
  v_batch reward_redemption_batches%rowtype;
  v_points integer;
begin
  if not exists (select 1 from users where id = p_actor_id and role = 'admin' and status = 'active') then
    raise exception 'INVALID_REDEMPTION_ACTOR';
  end if;
  if p_status not in ('fulfilled', 'cancelled', 'expired') then raise exception 'INVALID_REDEMPTION_STATUS'; end if;
  select * into v_batch from reward_redemption_batches where id = p_batch_id for update;
  if not found then raise exception 'REWARD_BATCH_NOT_FOUND'; end if;

  if p_status = 'fulfilled' then
    if v_batch.status <> 'pending' then raise exception 'INVALID_REDEMPTION_STATUS'; end if;
    return scan_reward_redemption_batch(v_batch.qr_token, p_actor_id);
  end if;

  if p_status = 'expired' then
    if v_batch.status <> 'pending' then raise exception 'INVALID_REDEMPTION_STATUS'; end if;
    update reward_redemption_batches set status = 'expired', updated_at = now() where id = p_batch_id;
    return jsonb_build_object('id', p_batch_id, 'status', 'expired', 'studentId', v_batch.student_id);
  end if;

  if v_batch.status <> 'fulfilled' then raise exception 'INVALID_REDEMPTION_STATUS'; end if;
  select coalesce(sum(points_total), 0)::integer into v_points from reward_redemption_items where batch_id = p_batch_id;
  update users set points = points + v_points, updated_at = now() where id = v_batch.student_id;
  perform set_config('ecoloop.stock_kind','refund',true);
  perform set_config('ecoloop.stock_reference',v_batch.id,true);
  update rewards r
  set stock = case when r.stock is null then null else r.stock + i.quantity end,
      updated_at = now()
  from reward_redemption_items i
  where i.batch_id = p_batch_id and r.id = i.reward_id;
  insert into point_history (user_id, class, bin_group, action, points, source, description, admin_note, status, reference_type, reference_id)
  values (v_batch.student_id, 'reward', 'Đổi thưởng', 'Hoàn điểm đổi thưởng', v_points, 'reward_refund', 'Hoàn điểm và tồn kho do hủy đổi thưởng', p_note, 'confirmed', 'reward_redemption_batch', p_batch_id);
  update reward_redemption_batches set status = 'cancelled', updated_at = now() where id = p_batch_id;
  return jsonb_build_object('id', p_batch_id, 'status', p_status, 'studentId', v_batch.student_id);
end;
$$;

create or replace function adjust_manual_points(
  p_user_id text,
  p_admin_id text,
  p_points integer,
  p_reason text,
  p_reference_type text default 'manual_point',
  p_reference_id text default ''
)
returns jsonb
language plpgsql
as $$
declare
  v_balance integer;
  v_next integer;
  v_history_id bigint;
begin
  if not exists (select 1 from users where id = p_admin_id and role = 'admin' and status = 'active') then
    raise exception 'INVALID_MANUAL_POINT_ACTOR';
  end if;
  if p_points is null or p_points = 0 or nullif(trim(p_reason), '') is null then
    raise exception 'INVALID_MANUAL_POINT';
  end if;
  if nullif(trim(p_reference_id), '') is not null and exists (
    select 1 from point_history
    where reference_type = trim(p_reference_type)
      and reference_id = trim(p_reference_id)
  ) then
    return jsonb_build_object('userId', p_user_id, 'points', 0, 'balanceBefore', null, 'balanceAfter', null, 'duplicate', true);
  end if;
  select points into v_balance from users where id = p_user_id for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  v_next := v_balance + p_points;
  if v_next < 0 then raise exception 'POINT_BALANCE_WOULD_BE_NEGATIVE'; end if;
  update users set points = v_next, updated_at = now() where id = p_user_id;
  insert into point_history (user_id, class, bin_group, action, points, source, description, admin_note, status, reference_type, reference_id)
  values (p_user_id, 'manual_adjustment', 'Điều chỉnh', trim(p_reason), p_points, 'manual_adjustment', trim(p_reason), trim(p_reason), 'confirmed', coalesce(nullif(trim(p_reference_type), ''), 'manual_point'), coalesce(nullif(trim(p_reference_id), ''), p_admin_id))
  returning id into v_history_id;
  return jsonb_build_object('userId', p_user_id, 'points', p_points, 'balanceBefore', v_balance, 'balanceAfter', v_next, 'historyId', v_history_id);
end;
$$;

create index if not exists idx_users_email on users(lower(email));
create index if not exists idx_bins_status on bins(status);
create index if not exists idx_recycling_submissions_user_id on recycling_submissions(user_id);
create index if not exists idx_recycling_submissions_bin_id on recycling_submissions(bin_id);
create index if not exists idx_recycling_submissions_status on recycling_submissions(status);
create index if not exists idx_bin_collections_bin_id_collected_at on bin_collections(bin_id, collected_at desc);
create index if not exists idx_qr_scan_logs_qr_token on qr_scan_logs(qr_token);
create index if not exists idx_point_history_submission_id on point_history(submission_id);
create index if not exists idx_user_missions_user_id on user_missions(user_id);
create index if not exists idx_mission_events_user_id on mission_events(user_id);

create or replace function apply_mission_event(
  p_user_id text,
  p_event_type text,
  p_event_id text,
  p_waste_type_id text default null,
  p_increment integer default 1
)
returns integer
language plpgsql
as $$
declare
  v_mission missions%rowtype;
  v_progress user_missions%rowtype;
  v_event_row_id text;
  v_previous_completed boolean;
  v_processed integer := 0;
  v_increment integer := greatest(1, coalesce(p_increment, 1));
begin
  if nullif(trim(p_event_type), '') is null or nullif(trim(p_event_id), '') is null then
    raise exception 'MISSION_EVENT_REQUIRED';
  end if;

  for v_mission in
    select *
    from missions
    where status = 'active'
      and event_type = p_event_type
      and (filter_waste_type_id is null or filter_waste_type_id = p_waste_type_id)
    order by id
    for update
  loop
    v_event_row_id := null;
    insert into mission_events (user_id, mission_id, event_type, event_id, increment)
    values (p_user_id, v_mission.id, p_event_type, p_event_id, v_increment)
    on conflict (user_id, mission_id, event_type, event_id) do nothing
    returning id into v_event_row_id;
    if v_event_row_id is null then
      continue;
    end if;

    select completed into v_previous_completed
    from user_missions
    where user_id = p_user_id and mission_id = v_mission.id
    for update;
    if not found then
      v_previous_completed := false;
    end if;

    insert into user_missions (user_id, mission_id, current, completed, status)
    values (p_user_id, v_mission.id, least(v_mission.target, v_increment), false, 'active')
    on conflict (user_id, mission_id) do update
    set current = least(v_mission.target, user_missions.current + v_increment),
        updated_at = now()
    returning * into v_progress;

    if v_progress.current >= v_mission.target and not v_previous_completed then
      update user_missions
      set completed = true, status = 'completed', updated_at = now()
      where id = v_progress.id
      returning * into v_progress;

      if v_mission.reward_points > 0 then
        update users
        set points = points + v_mission.reward_points, updated_at = now()
        where id = p_user_id;
        insert into point_history
          (user_id, class, bin_group, action, points, source, description,
           status, reference_type, reference_id)
        values
          (p_user_id, 'mission', 'Nhiệm vụ', v_mission.title,
           v_mission.reward_points, 'mission_reward',
           'Hoàn thành nhiệm vụ ' || v_mission.title, 'confirmed',
           'mission', v_mission.id);
      end if;
    end if;
    v_processed := v_processed + 1;
  end loop;
  return v_processed;
end;
$$;

drop function if exists create_recycling_submission(text, text, text, numeric, text, text, text);

create or replace function create_recycling_submission(
  p_user_id text,
  p_bin_id text,
  p_waste_type_id text,
  p_quantity numeric,
  p_proof_image_url text default '',
  p_proof_image_hash text default '',
  p_prediction_id text default ''
)
returns jsonb
language plpgsql
as $$
declare
  v_waste waste_types%rowtype;
  v_submission recycling_submissions%rowtype;
  v_token text := 'ECL-SUB-' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS') || '-' || lpad(floor(random() * 1000000)::text, 6, '0');
  v_proof_url text := nullif(trim(coalesce(p_proof_image_url, '')), '');
  v_proof_hash text := nullif(trim(coalesce(p_proof_image_hash, '')), '');
  v_prediction_id text := nullif(trim(coalesce(p_prediction_id, '')), '');
  v_prediction_class text := '';
  v_corrected_class text := null;
begin
  if not exists (select 1 from users where id = p_user_id and role = 'student' and status = 'active') then
    raise exception 'INVALID_STUDENT';
  end if;
  if not exists (select 1 from bins where id = p_bin_id and status = 'active') then
    raise exception 'INVALID_STATION';
  end if;
  select * into v_waste from waste_types where id = p_waste_type_id and status = 'active' for share;
  if not found then
    raise exception 'INVALID_WASTE_TYPE';
  end if;
  if coalesce(p_quantity, 0) <= 0 then
    raise exception 'INVALID_QUANTITY';
  end if;
  if v_proof_url is null then
    raise exception 'PROOF_IMAGE_REQUIRED';
  end if;

  if v_prediction_id is not null then
    select class into v_prediction_class from predictions where id = v_prediction_id;
    if not found then
      v_prediction_id := null;
    else
      v_corrected_class := ai_training_class_for_waste(p_waste_type_id, v_waste.name);
      if lower(coalesce(v_prediction_class, '')) = v_corrected_class then
        v_corrected_class := null;
      else
        update predictions
        set corrected_class = v_corrected_class,
            corrected_waste_type_id = p_waste_type_id
        where id = v_prediction_id;
      end if;
    end if;
  end if;

  insert into recycling_submissions (user_id, bin_id, waste_type_id, prediction_id, corrected_class, corrected_waste_type_id, quantity, unit, qr_token, expired_at)
  values (p_user_id, p_bin_id, p_waste_type_id, v_prediction_id, v_corrected_class, case when v_corrected_class is not null then p_waste_type_id else null end, p_quantity, v_waste.unit, v_token, now() + interval '45 minutes')
  returning * into v_submission;

  if v_proof_url is not null then
    insert into proof_images (id, submission_id, image_url, image_hash, verification_code, status, note)
    values (
      gen_random_uuid()::text,
      v_submission.id,
      v_proof_url,
      coalesce(v_proof_hash, ''),
      coalesce(left(v_proof_hash, 12), left(md5(v_proof_url), 12)),
      'pending',
      case when nullif(trim(coalesce(p_prediction_id, '')), '') is not null
        then 'Ảnh sinh viên gửi kèm khi tạo QR; prediction=' || trim(p_prediction_id)
        else 'Ảnh sinh viên gửi kèm khi tạo QR'
      end
    );
  end if;

  select * into v_submission from recycling_submissions where id = v_submission.id;
  return jsonb_build_object(
    'id', v_submission.id,
    'userId', v_submission.user_id,
    'binId', v_submission.bin_id,
    'wasteTypeId', v_submission.waste_type_id,
    'quantity', v_submission.quantity,
    'unit', v_submission.unit,
    'createdAt', v_submission.created_at,
    'qrToken', v_submission.qr_token,
    'expiredAt', v_submission.expired_at,
    'status', v_submission.status,
    'predictionId', v_submission.prediction_id,
    'correctedClass', v_submission.corrected_class,
    'correctedWasteTypeId', v_submission.corrected_waste_type_id,
    'pointsPerUnitSnapshot', v_submission.points_per_unit_snapshot,
    'riskReasons', v_submission.risk_reasons
  );
end;
$$;

create or replace function scan_recycling_qr(
  p_qr_token text,
  p_scanned_by text,
  p_station_id text
)
returns jsonb
language plpgsql
as $$
declare
  v_submission recycling_submissions%rowtype;
  v_result text;
begin
  if not has_campus_permission(p_scanned_by,'contribution.verify',p_station_id) then
    raise exception 'INVALID_VOLUNTEER';
  end if;

  select * into v_submission from recycling_submissions where qr_token = p_qr_token for update;
  if not found then
    insert into qr_scan_logs (qr_token, scanned_by, station_id, result, note)
    values (coalesce(p_qr_token, ''), p_scanned_by, p_station_id, 'INVALID_TOKEN', 'QR token không tồn tại');
    return jsonb_build_object('result', 'INVALID_TOKEN');
  end if;

  if v_submission.user_id=p_scanned_by then raise exception 'SELF_SUBMISSION_FORBIDDEN'; end if;
  if v_submission.status in ('QR_SCANNED', 'POINT_CONFIRMED', 'REJECTED', 'PENDING_REVIEW') then
    v_result := 'ALREADY_USED';
  elsif v_submission.expired_at < now() then
    v_result := 'EXPIRED';
    update recycling_submissions set status = 'EXPIRED' where id = v_submission.id;
  elsif v_submission.bin_id <> p_station_id then
    v_result := 'WRONG_STATION';
  else
    perform require_volunteer_duty(p_scanned_by, p_station_id);
    v_result := 'SUCCESS';
    update recycling_submissions
    set status = 'QR_SCANNED', verified_by = p_scanned_by, verified_at = now()
    where id = v_submission.id;
  end if;

  insert into qr_scan_logs (qr_token, scanned_by, station_id, result, note)
  values (p_qr_token, p_scanned_by, p_station_id, v_result, '');

  return jsonb_build_object('result', v_result, 'submissionId', v_submission.id);
end;
$$;

create or replace function confirm_recycling_submission(
  p_submission_id text,
  p_volunteer_id text,
  p_actual_quantity numeric,
  p_note text default ''
)
returns jsonb
language plpgsql
as $$
declare
  v_submission recycling_submissions%rowtype;
  v_waste waste_types%rowtype;
  v_points integer;
  v_actor_role text;
  v_max numeric;
begin
  select role into v_actor_role
  from users
  where id = p_volunteer_id and status = 'active';
  if not found then
    raise exception 'INVALID_VOLUNTEER';
  end if;

  perform 1 from bins where id=(select bin_id from recycling_submissions where id=p_submission_id) for no key update;
  select * into v_submission from recycling_submissions where id = p_submission_id for update;
  if not found then
    raise exception 'SUBMISSION_NOT_FOUND';
  end if;
  if v_actor_role = 'admin' then
    if v_submission.status not in ('CREATED', 'QR_SCANNED', 'PENDING_REVIEW') then
      raise exception 'INVALID_SUBMISSION_STATUS';
    end if;
  elsif v_submission.status <> 'QR_SCANNED' then
    raise exception 'INVALID_SUBMISSION_STATUS';
  end if;
  if p_actual_quantity is null or p_actual_quantity <= 0 then
    raise exception 'INVALID_QUANTITY';
  end if;
  if v_submission.user_id=p_volunteer_id then raise exception 'SELF_SUBMISSION_FORBIDDEN'; end if;
  if not has_campus_permission(p_volunteer_id,'contribution.verify',v_submission.bin_id) then raise exception 'OPERATION_PERMISSION_REQUIRED'; end if;
  if v_actor_role <> 'admin' and v_submission.verified_by is distinct from p_volunteer_id then
    raise exception 'SUBMISSION_ACTOR_MISMATCH';
  end if;
  perform require_volunteer_duty(p_volunteer_id, v_submission.bin_id);
  if not exists (select 1 from proof_images where submission_id = p_submission_id and status <> 'rejected') then
    raise exception 'PROOF_IMAGE_REQUIRED';
  end if;

  select case v_submission.unit when 'kg' then max_kg_quantity when 'g' then max_g_quantity else max_item_quantity end
  into v_max from risk_settings where id = 'default';
  if v_max > 0 and p_actual_quantity > v_max then
    update recycling_submissions set risk_reasons = case when risk_reasons ? 'QUANTITY_LIMIT' then risk_reasons else risk_reasons || '["QUANTITY_LIMIT"]'::jsonb end
    where id = p_submission_id returning * into v_submission;
    if v_actor_role <> 'admin' then
      update recycling_submissions set status = 'PENDING_REVIEW', actual_quantity = p_actual_quantity where id = p_submission_id;
      return jsonb_build_object('status', 'PENDING_REVIEW', 'points', 0, 'submissionId', p_submission_id);
    end if;
  end if;
  if jsonb_array_length(v_submission.risk_reasons) > 0 then
    if v_actor_role <> 'admin' then raise exception 'RISK_REVIEW_REQUIRED'; end if;
    if nullif(trim(p_note), '') is null then raise exception 'REVIEW_REASON_REQUIRED'; end if;
    update recycling_submissions set risk_reviewed_by = p_volunteer_id, risk_review_note = p_note where id = p_submission_id;
  end if;
  perform set_config('ecoloop.actor_id', p_volunteer_id, true);
  perform set_config('ecoloop.reason', coalesce(p_note, ''), true);
  select * into v_waste from waste_types where id = v_submission.waste_type_id;
  v_points := greatest(0, ceil(coalesce(p_actual_quantity, v_submission.quantity) * coalesce(v_submission.points_per_unit_snapshot, v_waste.point_per_unit, 0))::integer);

  update recycling_submissions
  set status = 'POINT_CONFIRMED',
      actual_quantity = coalesce(p_actual_quantity, quantity),
      verified_by = p_volunteer_id,
      verified_at = now(),
      volunteer_note = coalesce(p_note, '')
  where id = p_submission_id;

  update users set points = points + v_points where id = v_submission.user_id;

  insert into point_history (submission_id, user_id, bin_id, class, bin_group, action, points, source, description, admin_note)
  values (
    p_submission_id,
    v_submission.user_id,
    v_submission.bin_id,
    coalesce(v_submission.waste_type_id, 'recycling'),
    coalesce((select bin_group from bins where id = v_submission.bin_id), 'Tái chế'),
    'Xác nhận QR tái chế',
    v_points,
    'qr_submission',
    'Cộng điểm từ giao dịch QR',
    coalesce(p_note, '')
  );

  perform apply_mission_event(
    v_submission.user_id,
    'submission_confirmed',
    p_submission_id,
    v_submission.waste_type_id,
    greatest(1, ceil(coalesce(p_actual_quantity, v_submission.quantity))::integer)
  );

  return jsonb_build_object('status', 'POINT_CONFIRMED', 'points', v_points, 'submissionId', p_submission_id);
end;
$$;

create or replace function reject_recycling_submission(
  p_submission_id text,
  p_volunteer_id text,
  p_note text default ''
)
returns jsonb
language plpgsql
as $$
declare
  v_submission recycling_submissions%rowtype;
  v_actor_role text;
begin
  select role into v_actor_role
  from users
  where id = p_volunteer_id and status = 'active';
  if not found then
    raise exception 'INVALID_VOLUNTEER';
  end if;
  select * into v_submission
  from recycling_submissions
  where id = p_submission_id
  for update;
  if not found or v_submission.status not in ('CREATED', 'QR_SCANNED', 'PENDING_REVIEW') then
    raise exception 'INVALID_SUBMISSION_STATUS';
  end if;
  if v_submission.user_id=p_volunteer_id then raise exception 'SELF_SUBMISSION_FORBIDDEN'; end if;
  if not has_campus_permission(p_volunteer_id,'contribution.verify',v_submission.bin_id) then raise exception 'OPERATION_PERMISSION_REQUIRED'; end if;
  if v_actor_role <> 'admin' and v_submission.verified_by is distinct from p_volunteer_id then
    raise exception 'SUBMISSION_ACTOR_MISMATCH';
  end if;
  update recycling_submissions
  set status = 'REJECTED',
      verified_by = p_volunteer_id,
      verified_at = now(),
      volunteer_note = coalesce(p_note, '')
  where id = p_submission_id;
  return jsonb_build_object('status', 'REJECTED', 'submissionId', p_submission_id);
end;
$$;

create or replace function request_recycling_review(
  p_submission_id text,
  p_volunteer_id text,
  p_note text default ''
)
returns jsonb
language plpgsql
as $$
declare
  v_submission recycling_submissions%rowtype;
  v_actor_role text;
begin
  select role into v_actor_role
  from users
  where id = p_volunteer_id and status = 'active';
  if not found then
    raise exception 'INVALID_VOLUNTEER';
  end if;
  select * into v_submission
  from recycling_submissions
  where id = p_submission_id
  for update;
  if not found or v_submission.status not in ('CREATED', 'QR_SCANNED') then
    raise exception 'INVALID_SUBMISSION_STATUS';
  end if;
  if v_submission.user_id=p_volunteer_id then raise exception 'SELF_SUBMISSION_FORBIDDEN'; end if;
  if not has_campus_permission(p_volunteer_id,'contribution.verify',v_submission.bin_id) then raise exception 'OPERATION_PERMISSION_REQUIRED'; end if;
  if v_actor_role <> 'admin' and v_submission.verified_by is distinct from p_volunteer_id then
    raise exception 'SUBMISSION_ACTOR_MISMATCH';
  end if;
  update recycling_submissions
  set status = 'PENDING_REVIEW',
      verified_by = p_volunteer_id,
      verified_at = now(),
      volunteer_note = coalesce(p_note, '')
  where id = p_submission_id;
  return jsonb_build_object('status', 'PENDING_REVIEW', 'submissionId', p_submission_id);
end;
$$;


-- Transaction integrity upgrade, safe to reapply to an existing installation.
create table if not exists auth_sessions (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists idx_auth_sessions_user on auth_sessions(user_id);

create table if not exists password_reset_requests (
  id text primary key,
  email_digest text not null,
  user_id text references users(id) on delete cascade,
  code_hash text not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);
create index if not exists idx_password_reset_email_time on password_reset_requests(email_digest, created_at desc);

create table if not exists audit_logs (
  id bigint generated always as identity primary key,
  actor_id text,
  action text not null,
  resource text not null,
  resource_id text not null,
  reason text not null default '',
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_logs_time on audit_logs(created_at desc, id desc);
create index if not exists idx_audit_logs_resource on audit_logs(resource, resource_id);

create table if not exists risk_settings (
  id text primary key default 'default' check (id = 'default'),
  duplicate_image_enabled boolean not null default true,
  max_item_quantity numeric not null default 0 check (max_item_quantity >= 0),
  max_kg_quantity numeric not null default 0 check (max_kg_quantity >= 0),
  max_g_quantity numeric not null default 0 check (max_g_quantity >= 0),
  max_submissions_per_hour integer not null default 0 check (max_submissions_per_hour >= 0),
  updated_at timestamptz not null default now()
);
insert into risk_settings(id) values ('default') on conflict do nothing;

alter table recycling_submissions add column if not exists points_per_unit_snapshot integer check (points_per_unit_snapshot >= 0);
alter table recycling_submissions add column if not exists risk_reasons jsonb not null default '[]'::jsonb;
alter table recycling_submissions add column if not exists risk_reviewed_by text references users(id) on delete set null;
alter table recycling_submissions add column if not exists risk_review_note text not null default '';
alter table waste_types add column if not exists points_enabled boolean not null default true;
-- Existing open transactions obtain their baseline from the current catalog once.
update recycling_submissions s set points_per_unit_snapshot = w.point_per_unit
from waste_types w where s.waste_type_id = w.id and s.points_per_unit_snapshot is null
and s.status in ('CREATED', 'QR_SCANNED', 'PENDING_REVIEW');
create index if not exists idx_proof_images_hash on proof_images(image_hash) where image_hash <> '';
create index if not exists idx_submission_user_created on recycling_submissions(user_id, created_at);

create or replace function record_audit_change() returns trigger language plpgsql as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_actor text := nullif(current_setting('ecoloop.actor_id', true), '');
  v_reason text := coalesce(current_setting('ecoloop.reason', true), '');
begin
  if TG_TABLE_NAME='iot_devices' and TG_OP='UPDATE' then
    if (OLD.name,OLD.bin_id,OLD.key_hash,OLD.key_version,OLD.status) is not distinct from
       (NEW.name,NEW.bin_id,NEW.key_hash,NEW.key_version,NEW.status) then return null; end if;
  end if;
  if TG_OP <> 'INSERT' then v_before := to_jsonb(OLD) - 'password_hash' - 'partner_token_hash' - 'key_hash'; end if;
  if TG_OP <> 'DELETE' then v_after := to_jsonb(NEW) - 'password_hash' - 'partner_token_hash' - 'key_hash'; end if;
  if TG_TABLE_NAME = 'users' and TG_OP = 'UPDATE' then
    if OLD.password_hash is distinct from NEW.password_hash then
      v_before := v_before || jsonb_build_object('passwordChanged', false);
      v_after := v_after || jsonb_build_object('passwordChanged', true);
    end if;
  end if;
  if v_before is not distinct from v_after then return null; end if;
  insert into audit_logs(actor_id, action, resource, resource_id, reason, before_data, after_data)
  values (v_actor, TG_OP, TG_TABLE_NAME, coalesce(v_after->>'id', v_before->>'id', v_after->>'submission_id', v_before->>'submission_id',
    (v_after->>'group_id')||':'||(v_after->>'user_id'),(v_before->>'group_id')||':'||(v_before->>'user_id'),v_after->>'key',v_before->>'key',(v_after->>'period_id')||':'||(v_after->>'user_id'),(v_after->>'job_id')||':'||(v_after->>'user_id'),(v_after->>'batch_id')||':'||coalesce(v_after->>'reward_id','points'),(v_before->>'batch_id')||':'||coalesce(v_before->>'reward_id','points'),''),
    coalesce(nullif(v_reason, ''), v_after->>'volunteer_note', v_after->>'admin_note', ''), v_before, v_after);
  return null;
end;
$$;

do $$
declare v_table text;
begin
  foreach v_table in array array['users','waste_types','point_rules','recycling_submissions','point_history','rewards','reward_redemption_batches','risk_settings','settings'] loop
    execute format('drop trigger if exists integrity_audit on %I', v_table);
    execute format('create trigger integrity_audit after insert or update or delete on %I for each row execute function record_audit_change()', v_table);
  end loop;
end;
$$;

create or replace function revoke_password_sessions() returns trigger language plpgsql as $$
begin
  if OLD.password_hash is distinct from NEW.password_hash or OLD.status is distinct from NEW.status or OLD.role is distinct from NEW.role then
    update auth_sessions set revoked_at = now() where user_id = NEW.id and revoked_at is null;
    update password_reset_requests set consumed_at = now() where user_id = NEW.id and consumed_at is null;
  end if;
  return NEW;
end;
$$;
drop trigger if exists integrity_password_sessions on users;
create trigger integrity_password_sessions after update of password_hash, status, role on users
for each row execute function revoke_password_sessions();

create or replace function protect_last_active_admin() returns trigger language plpgsql as $$
begin
  if OLD.role='admin' and OLD.status='active' then
    if TG_OP='DELETE' or NEW.role is distinct from 'admin' or NEW.status is distinct from 'active' then
      perform pg_advisory_xact_lock(737418299418);
      if not exists(select 1 from users where role='admin' and status='active' and id<>OLD.id) then
        raise exception 'LAST_ACTIVE_ADMIN';
      end if;
    end if;
  end if;
  if TG_OP='DELETE' then return OLD; end if;
  return NEW;
end; $$;
drop trigger if exists integrity_last_admin on users;
create trigger integrity_last_admin before update of role,status or delete on users for each row execute function protect_last_active_admin();

-- Scoped operational grants. Existing volunteer authority is imported only once.
create table if not exists permission_grants (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references users(id) on delete restrict,
  permission text not null check(permission in ('contribution.verify','reward.fulfill')),
  bin_id text references bins(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz,
  status text not null default 'active' check(status in ('active','revoked')),
  legacy boolean not null default false,
  granted_by text references users(id) on delete restrict,
  reason text not null,
  revoked_by text references users(id) on delete restrict,
  revoked_at timestamptz,
  revoke_reason text not null default '',
  created_at timestamptz not null default now(),
  check(ends_at is null or ends_at>starts_at),
  check(legacy or ends_at is not null)
);
create index if not exists idx_permission_user on permission_grants(user_id,permission,status,ends_at);
create index if not exists idx_permission_bin on permission_grants(bin_id);
create table if not exists schema_upgrade_markers(id text primary key,applied_at timestamptz not null default now());
do $$ begin
  if not exists(select 1 from schema_upgrade_markers where id='scoped_permissions_v1') then
    insert into permission_grants(id,user_id,permission,starts_at,legacy,reason)
    select 'legacy:'||u.id||':'||p,u.id,p,now(),true,'Quyền kế thừa từ vai trò volunteer trước nâng cấp; cần rà soát phạm vi/thời hạn'
    from users u cross join unnest(array['contribution.verify','reward.fulfill']) p where u.role='volunteer'
    on conflict(id) do nothing;
    insert into schema_upgrade_markers(id) values('scoped_permissions_v1');
  end if;
end; $$;
create or replace function has_campus_permission(p_actor text,p_permission text,p_bin text default null)
returns boolean language plpgsql as $$
declare v_role text; v_grant text;
begin
  select role into v_role from users where id=p_actor and status='active';
  if v_role='admin' then return true; end if;
  if v_role is null then return false; end if;
  select id into v_grant from permission_grants where user_id=p_actor and permission=p_permission and status='active'
    and starts_at<=now() and (ends_at is null or ends_at>now()) and ((inventory_location_id is null and (bin_id is null or bin_id=p_bin)) or (p_permission='reward.fulfill' and inventory_location_id=(select b.inventory_location_id from bins b where b.id=p_bin)))
    order by id limit 1 for share;
  return v_grant is not null;
end; $$;
drop trigger if exists integrity_audit on permission_grants;
create trigger integrity_audit after insert or update or delete on permission_grants for each row execute function record_audit_change();

create or replace function prepare_submission_integrity() returns trigger language plpgsql as $$
declare
  v_settings risk_settings%rowtype;
  v_max numeric;
  v_recent integer;
begin
  -- Serializes submissions from the same account for frequency checks.
  perform 1 from users where id = NEW.user_id for update;
  select * into v_settings from risk_settings where id = 'default';
  if NEW.points_per_unit_snapshot is null then
    select case when points_enabled then point_per_unit else 0 end into NEW.points_per_unit_snapshot from waste_types where id = NEW.waste_type_id;
  end if;
  v_max := case NEW.unit when 'kg' then v_settings.max_kg_quantity when 'g' then v_settings.max_g_quantity else v_settings.max_item_quantity end;
  if v_max > 0 and NEW.quantity > v_max then
    NEW.risk_reasons := NEW.risk_reasons || '["QUANTITY_LIMIT"]'::jsonb;
  end if;
  if v_settings.max_submissions_per_hour > 0 then
    select count(*) into v_recent from recycling_submissions where user_id = NEW.user_id and created_at > now() - interval '1 hour';
    if v_recent >= v_settings.max_submissions_per_hour then
      NEW.risk_reasons := NEW.risk_reasons || '["FREQUENCY_LIMIT"]'::jsonb;
    end if;
  end if;
  if jsonb_array_length(NEW.risk_reasons) > 0 and NEW.status = 'CREATED' then NEW.status := 'PENDING_REVIEW'; end if;
  return NEW;
end;
$$;
drop trigger if exists integrity_submission_insert on recycling_submissions;
create trigger integrity_submission_insert before insert on recycling_submissions
for each row execute function prepare_submission_integrity();

create or replace function flag_duplicate_proof() returns trigger language plpgsql as $$
begin
  if coalesce(NEW.image_hash, '') = '' then return NEW; end if;
  if not (select duplicate_image_enabled from risk_settings where id = 'default') then return NEW; end if;
  -- Serialize identical hashes so simultaneous uploads cannot evade comparison.
  perform pg_advisory_xact_lock(hashtextextended(NEW.image_hash, 0));
  if exists (select 1 from proof_images where image_hash = NEW.image_hash and submission_id <> NEW.submission_id) then
    update recycling_submissions set status = 'PENDING_REVIEW',
      risk_reasons = case when risk_reasons ? 'DUPLICATE_IMAGE' then risk_reasons else risk_reasons || '["DUPLICATE_IMAGE"]'::jsonb end
    where id = NEW.submission_id and status in ('CREATED', 'QR_SCANNED', 'PENDING_REVIEW');
  end if;
  return NEW;
end;
$$;
drop trigger if exists integrity_proof_duplicate on proof_images;
create trigger integrity_proof_duplicate before insert on proof_images
for each row execute function flag_duplicate_proof();


-- Legacy API/seed updates also affect the canonical rates atomically.
create or replace function legacy_rule_matches_waste(p_id text, p_name text, p_keys text[])
returns boolean language sql immutable as $$
  select exists (
    select 1 from unnest(p_keys) as alias(key)
    where lower(trim(key)) in (lower(trim(p_id)), lower(trim(p_name)))
       or (ai_training_class_for_waste(p_id, p_name) <> 'trash'
           and ai_training_class_for_waste(p_id, p_name) = ai_training_class_for_waste(key, key))
  );
$$;

create or replace function apply_legacy_point_rule() returns trigger language plpgsql as $$
begin
  update waste_types set point_per_unit = NEW.points, points_enabled = NEW.enabled, updated_at = now()
  where legacy_rule_matches_waste(id, name, NEW.class_keys);
  return NEW;
end;
$$;
drop trigger if exists integrity_legacy_point_rule on point_rules;
create trigger integrity_legacy_point_rule after insert or update on point_rules
for each row execute function apply_legacy_point_rule();


-- Campus operations upgrade.
create table if not exists duty_shifts (
  id text primary key default gen_random_uuid()::text,
  volunteer_id text not null references users(id) on delete restrict,
  bin_id text not null references bins(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','checked_in','completed','cancelled')),
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  note text not null default '',
  created_by text references users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists idx_duty_volunteer_time on duty_shifts(volunteer_id, starts_at, ends_at);
create index if not exists idx_duty_bin on duty_shifts(bin_id);
create unique index if not exists idx_duty_one_checkin on duty_shifts(volunteer_id) where status='checked_in';

create table if not exists collection_tasks (
  id text primary key default gen_random_uuid()::text,
  bin_id text not null references bins(id) on delete restrict,
  assigned_to text not null references users(id) on delete restrict,
  task_type text not null check (task_type in ('collection','maintenance')),
  due_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','in_progress','completed','cancelled')),
  note text not null default '',
  completion_note text not null default '',
  created_by text references users(id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);
create index if not exists idx_task_assignee on collection_tasks(assigned_to, due_at);
create index if not exists idx_task_bin on collection_tasks(bin_id);
alter table bin_collections add column if not exists task_id text unique references collection_tasks(id) on delete restrict;
alter table bin_collections add column if not exists snapshot_complete boolean not null default false;

create table if not exists bin_collection_submissions (
  submission_id text primary key references recycling_submissions(id) on delete restrict,
  collection_id text not null references bin_collections(id) on delete restrict
);
create index if not exists idx_collection_submission_collection on bin_collection_submissions(collection_id);
create table if not exists bin_collection_items (
  id text primary key default gen_random_uuid()::text,
  collection_id text not null references bin_collections(id) on delete restrict,
  waste_type_id text references waste_types(id) on delete restrict,
  waste_type_name text not null,
  quantity numeric not null check (quantity > 0),
  unit text not null
);
create index if not exists idx_collection_item_collection on bin_collection_items(collection_id);
create index if not exists idx_collection_item_waste on bin_collection_items(waste_type_id);

create table if not exists recycling_partners (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  contact_name text not null default '',
  email text not null default '',
  phone text not null default '',
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now()
);
create table if not exists recycling_batches (
  id text primary key default gen_random_uuid()::text,
  partner_id text not null references recycling_partners(id) on delete restrict,
  partner_name text not null,
  status text not null default 'draft' check (status in ('draft','dispatched','received','cancelled')),
  note text not null default '',
  created_by text references users(id) on delete set null,
  created_at timestamptz not null default now(),
  dispatched_at timestamptz,
  partner_token_hash text unique,
  token_expires_at timestamptz,
  received_at timestamptz,
  received_by text not null default '',
  receipt_note text not null default ''
);
create index if not exists idx_batch_partner on recycling_batches(partner_id);
create table if not exists recycling_batch_items (
  id text primary key default gen_random_uuid()::text,
  batch_id text not null references recycling_batches(id) on delete restrict,
  collection_item_id text not null references bin_collection_items(id) on delete restrict,
  waste_type_name text not null,
  sent_quantity numeric not null check (sent_quantity > 0),
  unit text not null,
  sent_weight_kg numeric(14,3) not null check (sent_weight_kg > 0),
  received_quantity numeric check (received_quantity >= 0),
  received_weight_kg numeric(14,3) check (received_weight_kg >= 0)
);
create index if not exists idx_batch_item_batch on recycling_batch_items(batch_id);
drop index if exists idx_batch_item_source;
create index if not exists idx_batch_item_source_history on recycling_batch_items(collection_item_id);
create table if not exists recycling_batch_sources (
  collection_item_id text primary key references bin_collection_items(id) on delete restrict,
  batch_id text not null references recycling_batches(id) on delete restrict
);
create index if not exists idx_batch_source_batch on recycling_batch_sources(batch_id);

do $$
declare v_table text;
begin
  foreach v_table in array array['duty_shifts','collection_tasks','bin_collections','bin_collection_items','bin_collection_submissions','recycling_partners','recycling_batches','recycling_batch_items'] loop
    execute format('drop trigger if exists integrity_audit on %I', v_table);
    execute format('create trigger integrity_audit after insert or update or delete on %I for each row execute function record_audit_change()', v_table);
  end loop;
end;
$$;

create or replace function require_volunteer_duty(p_actor text, p_bin text)
returns void language plpgsql as $$
declare v_role text; v_shift text;
begin
  select role into v_role from users where id=p_actor and status='active';
  if v_role='admin' then return; end if;
  if not has_campus_permission(p_actor,'contribution.verify',p_bin) then raise exception 'INVALID_VOLUNTEER'; end if;
  select id into v_shift from duty_shifts
  where volunteer_id=p_actor and bin_id=p_bin and status='checked_in'
    and starts_at<=now() and ends_at>now()
  for share;
  if v_shift is null then raise exception 'VOLUNTEER_DUTY_REQUIRED'; end if;
end;
$$;

-- Daily tools. All events and ledger entries commit with their source transaction.
create table if not exists client_requests (
  user_id text not null references users(id) on delete cascade,
  request_key text not null,
  kind text not null check(kind in ('submission','feedback')),
  payload_hash text not null,
  resource_id text not null,
  created_at timestamptz not null default now(),
  primary key(user_id,kind,request_key)
);
create table if not exists user_notifications (
  id bigint generated always as identity primary key,
  user_id text not null references users(id) on delete cascade,
  event_key text not null,
  kind text not null,
  title text not null,
  body text not null default '',
  resource_type text not null default '',
  resource_id text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique(user_id,event_key)
);
create index if not exists idx_notifications_user_time on user_notifications(user_id,id desc);
create table if not exists push_devices (
  token text primary key,
  user_id text not null references users(id) on delete cascade,
  session_id text not null references auth_sessions(id) on delete cascade,
  updated_at timestamptz not null default now(),
  enabled boolean not null default true
);
alter table push_devices add column if not exists enabled boolean not null default true;
create index if not exists idx_push_devices_user on push_devices(user_id);
create table if not exists notification_deliveries (
  id bigint generated always as identity primary key,
  notification_id bigint not null references user_notifications(id) on delete cascade,
  device_token text not null references push_devices(token) on delete cascade,
  status text not null default 'pending' check(status in ('pending','sent','failed','cancelled')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  provider_ticket text not null default '',
  last_error text not null default '',
  unique(notification_id,device_token)
);
create index if not exists idx_push_pending on notification_deliveries(next_attempt_at,id) where status='pending';
create or replace function queue_notification_delivery() returns trigger language plpgsql as $$
begin
  insert into notification_deliveries(notification_id,device_token)
  select new.id,d.token from push_devices d join auth_sessions s on s.id=d.session_id
  where d.user_id=new.user_id and d.enabled and s.revoked_at is null and s.expires_at>now();
  return new;
end; $$;

-- Engagement and measurement. Funding records are evidence, never bank payments.
create table if not exists model_versions (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  artifact_name text not null,
  sha256 text not null unique,
  class_keys jsonb not null,
  evaluation_note text not null,
  metrics jsonb not null default '{}',
  validated_at timestamptz not null default now(),
  created_by text not null references users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create table if not exists model_deployments (
  id bigint generated always as identity primary key,
  version_id text not null references model_versions(id) on delete restrict,
  deployed_by text not null references users(id) on delete restrict,
  note text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_model_deployment_version on model_deployments(version_id);
create table if not exists model_runtime_state (
  id text primary key check(id='default'),
  deployment_id bigint references model_deployments(id) on delete restrict
);
insert into model_runtime_state(id) values('default') on conflict do nothing;
create table if not exists model_inference_events (
  id text primary key default gen_random_uuid()::text,
  version_id text not null references model_versions(id) on delete restrict,
  user_id text references users(id) on delete set null,
  image_hash text not null,
  predicted_class text not null,
  confidence double precision not null check(confidence between 0 and 1),
  latency_ms double precision not null check(latency_ms>=0),
  created_at timestamptz not null default now()
);
create index if not exists idx_model_inference_version on model_inference_events(version_id,created_at desc);
create index if not exists idx_model_inference_user on model_inference_events(user_id);
create table if not exists sponsors (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  contact text not null default '',
  status text not null default 'active' check(status in ('active','inactive')),
  created_at timestamptz not null default now()
);
create table if not exists campaigns (
  id text primary key default gen_random_uuid()::text,
  title text not null,
  description text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  waste_type_id text references waste_types(id) on delete restrict,
  status text not null default 'active' check(status in ('active','closed')),
  created_by text references users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check(ends_at>starts_at)
);
create index if not exists idx_campaign_waste on campaigns(waste_type_id);
create table if not exists campaign_memberships (
  id text primary key default gen_random_uuid()::text,
  campaign_id text not null references campaigns(id) on delete restrict,
  user_id text not null references users(id) on delete restrict,
  joined_at timestamptz not null default now(),
  left_at timestamptz
);
create unique index if not exists idx_campaign_membership_active on campaign_memberships(campaign_id,user_id) where left_at is null;
create index if not exists idx_campaign_member_user on campaign_memberships(user_id,campaign_id,joined_at);
create table if not exists campaign_funding (
  id text primary key default gen_random_uuid()::text,
  campaign_id text not null references campaigns(id) on delete restrict,
  sponsor_id text references sponsors(id) on delete restrict,
  kind text not null check(kind in ('pledge','receipt','expense')),
  amount_vnd bigint not null check(amount_vnd>0 and amount_vnd<=1000000000000),
  reference text not null,
  note text not null,
  recorded_by text not null references users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(campaign_id,kind,reference)
);
create index if not exists idx_funding_sponsor on campaign_funding(sponsor_id);
alter table campaign_funding add column if not exists voided_at timestamptz;
alter table campaign_funding add column if not exists void_note text not null default '';
alter table campaign_funding add column if not exists voided_by text references users(id) on delete restrict;
create table if not exists community_groups (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  description text not null default '',
  status text not null default 'active' check(status in ('active','archived')),
  created_at timestamptz not null default now()
);
create table if not exists community_members (
  group_id text not null references community_groups(id) on delete restrict,
  user_id text not null references users(id) on delete restrict,
  joined_at timestamptz not null default now(),
  primary key(group_id,user_id)
);
create index if not exists idx_community_member_user on community_members(user_id);
create table if not exists community_messages (
  id text primary key default gen_random_uuid()::text,
  group_id text not null references community_groups(id) on delete restrict,
  user_id text not null references users(id) on delete restrict,
  parent_id text references community_messages(id) on delete restrict,
  message text not null check(length(trim(message)) between 1 and 2000),
  status text not null default 'pending' check(status in ('pending','published','hidden')),
  moderation_note text not null default '',
  moderated_by text references users(id) on delete restrict,
  moderated_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_community_message_group on community_messages(group_id,created_at desc);
create index if not exists idx_community_message_author on community_messages(user_id);
create index if not exists idx_community_message_parent on community_messages(parent_id);
create table if not exists impact_factors (
  id text primary key default gen_random_uuid()::text,
  waste_type_id text not null references waste_types(id) on delete restrict,
  kg_co2_per_kg numeric(14,6) not null check(kg_co2_per_kg>=0 and kg_co2_per_kg<=100000),
  source_url text not null,
  methodology text not null,
  effective_from timestamptz not null,
  created_by text not null references users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(waste_type_id,effective_from)
);
create index if not exists idx_impact_factor_effective on impact_factors(waste_type_id,effective_from desc);
create table if not exists iot_devices (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  bin_id text not null references bins(id) on delete restrict,
  key_hash text not null,
  key_version integer not null default 1,
  status text not null default 'active' check(status in ('active','revoked')),
  last_sequence bigint not null default -1,
  last_recorded_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);
alter table bins add column if not exists iot_recorded_at timestamptz;
create index if not exists idx_iot_device_bin on iot_devices(bin_id);
create table if not exists iot_readings (
  id bigint generated always as identity primary key,
  device_id text not null references iot_devices(id) on delete restrict,
  key_version integer not null,
  sequence bigint not null check(sequence>=0),
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  fullness integer not null check(fullness between 0 and 100),
  battery integer check(battery between 0 and 100),
  weight_kg numeric(14,3) check(weight_kg>=0),
  payload_hash text not null,
  applied boolean not null default false,
  unique(device_id,key_version,sequence)
);
alter table iot_readings add column if not exists applied boolean not null default false;
create index if not exists idx_iot_readings_device_time on iot_readings(device_id,received_at desc);
do $$ declare v_table text; begin
  foreach v_table in array array['model_versions','model_deployments','model_runtime_state','sponsors','campaigns','campaign_memberships','campaign_funding','community_groups','community_members','community_messages','impact_factors','iot_devices'] loop
    execute format('drop trigger if exists integrity_audit on %I',v_table);
    execute format('create trigger integrity_audit after insert or update or delete on %I for each row execute function record_audit_change()',v_table);
  end loop;
end; $$;
drop trigger if exists daily_push_queue on user_notifications;
create trigger daily_push_queue after insert on user_notifications for each row execute function queue_notification_delivery();
create table if not exists submission_appeals (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references users(id) on delete restrict,
  submission_id text not null references recycling_submissions(id) on delete restrict,
  message text not null check(length(trim(message)) between 1 and 2000),
  status text not null default 'open' check(status in ('open','accepted','rejected')),
  admin_response text not null default '',
  point_adjustment integer not null default 0,
  reviewed_by text references users(id) on delete restrict,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists idx_appeals_open_submission on submission_appeals(submission_id) where status='open';
create index if not exists idx_appeals_user on submission_appeals(user_id,created_at desc);
create table if not exists feedback_messages (
  id bigint generated always as identity primary key,
  feedback_id text not null references feedback(id) on delete cascade,
  author_id text not null references users(id) on delete restrict,
  author_role text not null check(author_role in ('student','volunteer','admin')),
  message text not null check(length(trim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists idx_feedback_messages_thread on feedback_messages(feedback_id,id);
alter table rewards add column if not exists minimum_stock integer not null default 0 check(minimum_stock>=0);
create table if not exists reward_stock_movements (
  id bigint generated always as identity primary key,
  reward_id text not null references rewards(id) on delete restrict,
  stock_before integer,
  stock_after integer,
  delta integer,
  kind text not null,
  reason text not null default '',
  reference_id text not null default '',
  actor_id text,
  created_at timestamptz not null default now()
);
create index if not exists idx_stock_movements_reward on reward_stock_movements(reward_id,id desc);
insert into reward_stock_movements(reward_id,stock_after,kind,reason)
select id,stock,'opening','Số dư đầu khi nâng cấp' from rewards r
where not exists(select 1 from reward_stock_movements m where m.reward_id=r.id);

create or replace function notify_user(p_user text,p_key text,p_kind text,p_title text,p_body text,p_type text,p_id text)
returns void language sql as $$
  insert into user_notifications(user_id,event_key,kind,title,body,resource_type,resource_id)
  select p_user,p_key,p_kind,p_title,p_body,p_type,p_id where p_user is not null
  on conflict(user_id,event_key) do nothing;
$$;
create or replace function notify_admins(p_key text,p_kind text,p_title text,p_body text,p_type text,p_id text)
returns void language sql as $$
  insert into user_notifications(user_id,event_key,kind,title,body,resource_type,resource_id)
  select id,p_key,p_kind,p_title,p_body,p_type,p_id from users where role='admin' and status='active'
  on conflict(user_id,event_key) do nothing;
$$;
create or replace function record_stock_movement() returns trigger language plpgsql as $$
declare v_before integer; v_kind text; v_reason text; v_ref text;
begin
  if inventory_active() then return new; end if;
  if tg_op='UPDATE' then v_before:=old.stock; end if;
  if tg_op='UPDATE' and new.stock is not distinct from old.stock then return new; end if;
  v_kind:=coalesce(nullif(current_setting('ecoloop.stock_kind',true),''),case when tg_op='INSERT' then 'opening' else 'catalog' end);
  v_reason:=coalesce(current_setting('ecoloop.stock_reason',true),'');
  v_ref:=coalesce(current_setting('ecoloop.stock_reference',true),'');
  insert into reward_stock_movements(reward_id,stock_before,stock_after,delta,kind,reason,reference_id,actor_id)
  values(new.id,v_before,new.stock,new.stock-v_before,v_kind,v_reason,v_ref,nullif(current_setting('ecoloop.actor_id',true),''));
  if new.stock is not null and new.stock<=new.minimum_stock then
    perform notify_admins('stock:'||new.id||':'||gen_random_uuid()::text,'stock','Quà sắp hết',new.title||' còn '||new.stock::text,'reward',new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists daily_stock_ledger on rewards;
create trigger daily_stock_ledger after insert or update of stock on rewards for each row execute function record_stock_movement();

create or replace function guard_participating_mission() returns trigger language plpgsql as $$
begin
  if tg_op='DELETE' then
    if exists(select 1 from mission_events where mission_id=old.id) then raise exception 'MISSION_HAS_PROGRESS'; end if;
    return old;
  end if;
  if (new.target,new.reward_points,new.event_type,new.filter_waste_type_id) is distinct from
     (old.target,old.reward_points,old.event_type,old.filter_waste_type_id)
     and exists(select 1 from mission_events where mission_id=old.id) then
    raise exception 'MISSION_HAS_PROGRESS';
  end if;
  return new;
end;
$$;
drop trigger if exists daily_mission_guard on missions;
create trigger daily_mission_guard before update or delete on missions for each row execute function guard_participating_mission();

create or replace function daily_domain_notification() returns trigger language plpgsql as $$
declare v_user text; v_body text; v_title text; v_kind text; v_key text; v_id text;
begin
  v_id:=new.id::text;
  v_kind:=tg_table_name;
  v_key:=tg_table_name||':'||v_id||':'||gen_random_uuid()::text;
  if tg_table_name='recycling_submissions' then
    if tg_op='INSERT' or new.status is not distinct from old.status or new.status not in ('POINT_CONFIRMED','REJECTED','PENDING_REVIEW') then return new; end if;
    v_key:=tg_table_name||':'||v_id||':'||new.status;
    v_user:=new.user_id; v_title:='Cập nhật lượt đóng góp'; v_body:=case new.status when 'POINT_CONFIRMED' then 'Lượt đóng góp đã được xác nhận và cộng điểm.' when 'REJECTED' then 'Lượt đóng góp bị từ chối. Bạn có thể gửi khiếu nại từ lịch sử.' else 'Lượt đóng góp đang được kiểm tra.' end;
  elsif tg_table_name='reward_redemption_batches' then
    if tg_op='UPDATE' and new.status is not distinct from old.status then return new; end if;
    v_key:=tg_table_name||':'||v_id||':'||new.status;
    v_user:=new.student_id; v_title:='Cập nhật đổi quà'; v_body:=case new.status when 'fulfilled' then 'Đổi quà thành công.' when 'cancelled' then 'Yêu cầu đổi quà đã hủy.' when 'expired' then 'Mã đổi quà đã hết hạn.' else 'Yêu cầu đổi quà đã được tạo.' end;
  elsif tg_table_name='feedback' then
    if tg_op='INSERT' then
      perform notify_admins(v_key,v_kind,'Phản hồi mới',left(new.message,160),'feedback',v_id); return new;
    end if;
    if (new.status,new.admin_note) is not distinct from (old.status,old.admin_note) then return new; end if;
    v_user:=new.user_id; v_title:='Cập nhật phản hồi'; v_body:=case when new.admin_note<>'' then new.admin_note else 'Trạng thái phản hồi đã được cập nhật.' end;
  elsif tg_table_name='point_history' then
    if new.source not in ('mission_reward','manual_adjustment','appeal_adjustment') then return new; end if;
    v_key:=tg_table_name||':'||v_id;
    v_user:=new.user_id; v_title:='Cập nhật điểm'; v_body:=new.action||' ('||new.points::text||' điểm)';
  elsif tg_table_name='duty_shifts' then
    if tg_op='UPDATE' and (new.status,new.starts_at,new.ends_at,new.bin_id) is not distinct from (old.status,old.starts_at,old.ends_at,old.bin_id) then return new; end if;
    v_user:=new.volunteer_id; v_title:='Cập nhật ca trực'; v_body:='Bạn có ca trực mới hoặc ca trực đã thay đổi. Mở mục Trực trạm để xem.';
  elsif tg_table_name='collection_tasks' then
    if tg_op='UPDATE' and (new.status,new.due_at,new.assigned_to) is not distinct from (old.status,old.due_at,old.assigned_to) then return new; end if;
    v_user:=new.assigned_to; v_title:='Cập nhật công việc'; v_body:='Công việc thu gom hoặc bảo trì đã được cập nhật.';
  elsif tg_table_name='submission_appeals' then
    if tg_op='INSERT' then
      perform notify_admins(v_key,v_kind,'Khiếu nại mới',left(new.message,160),'appeal',v_id); return new;
    end if;
    if new.status is not distinct from old.status then return new; end if;
    v_user:=new.user_id; v_title:='Kết quả khiếu nại'; v_body:=new.admin_response;
  end if;
  if v_user is not null then perform notify_user(v_user,v_key,v_kind,v_title,v_body,tg_table_name,v_id); end if;
  return new;
end;
$$;
do $$ declare v_table text; begin
  foreach v_table in array array['recycling_submissions','reward_redemption_batches','feedback','point_history','duty_shifts','collection_tasks','submission_appeals'] loop
    execute format('drop trigger if exists daily_notification on %I',v_table);
    execute format('create trigger daily_notification after insert or update on %I for each row execute function daily_domain_notification()',v_table);
  end loop;
  foreach v_table in array array['submission_appeals','feedback_messages','reward_stock_movements','missions'] loop
    execute format('drop trigger if exists integrity_audit on %I',v_table);
    execute format('create trigger integrity_audit after insert or update or delete on %I for each row execute function record_audit_change()',v_table);
  end loop;
end; $$;

-- Reward rights, reservations and independently inspected returns.
alter table rewards add column if not exists fulfillment_kind text not null default 'physical' check(fulfillment_kind in ('physical','voucher','service'));
create table if not exists reward_programs (
  id text primary key default gen_random_uuid()::text,
  title text not null,
  reward_id text not null references rewards(id) on delete restrict,
  quantity integer not null check(quantity between 1 and 1000),
  pickup_bin_id text not null references bins(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  max_per_user integer not null check(max_per_user between 1 and 1000),
  max_grants integer not null check(max_grants between 1 and 1000000),
  requires_second_approval boolean not null default true,
  status text not null default 'active' check(status in ('active','paused','recalled','closed')),
  campaign_id text references campaigns(id) on delete restrict,
  created_by text not null references users(id) on delete restrict,
  created_at timestamptz not null default now(),
  check(ends_at>starts_at)
);
alter table reward_redemption_items add column if not exists fulfillment_kind text not null default 'physical';
alter table reward_redemption_batches add column if not exists request_fingerprint text not null default '';
alter table reward_redemption_batches add column if not exists source_kind text not null default 'points_redemption';
alter table reward_redemption_batches add column if not exists source_reference text not null default '';
alter table reward_redemption_batches add column if not exists program_id text references reward_programs(id) on delete restrict;
alter table reward_redemption_batches add column if not exists pickup_bin_id text references bins(id) on delete restrict;
alter table reward_redemption_batches add column if not exists granted_by text references users(id) on delete restrict;
alter table reward_redemption_batches add column if not exists grant_note text not null default '';
alter table reward_redemption_batches add column if not exists revoked_by text references users(id) on delete restrict;
alter table reward_redemption_batches add column if not exists revoke_reason text not null default '';
alter table reward_redemption_batches drop constraint if exists reward_redemption_batches_status_check;
alter table reward_redemption_batches add constraint reward_redemption_batches_status_check check(status in ('pending','scanned','fulfilled','expired','rejected','cancelled','suspended','revoked','partially_returned','returned'));
create index if not exists idx_reward_batch_program on reward_redemption_batches(program_id,student_id);
create index if not exists idx_reward_batch_pickup on reward_redemption_batches(pickup_bin_id);
create unique index if not exists idx_reward_batch_source on reward_redemption_batches(source_kind,source_reference,student_id) where source_reference<>'';
drop index if exists idx_active_reward_batch_per_student;
create unique index if not exists idx_active_reward_batch_per_student on reward_redemption_batches(student_id) where status='pending' and source_kind='points_redemption';
create table if not exists point_holds (
  batch_id text primary key references reward_redemption_batches(id) on delete restrict,
  user_id text not null references users(id) on delete restrict,
  amount integer not null check(amount>=0),
  state text not null check(state in ('active','released','consumed')),
  expires_at timestamptz not null
);
create index if not exists idx_point_hold_user on point_holds(user_id,state,expires_at);
create table if not exists reward_reservations (
  batch_id text not null references reward_redemption_batches(id) on delete restrict,
  reward_id text not null references rewards(id) on delete restrict,
  quantity integer not null check(quantity>0),
  state text not null check(state in ('active','released','consumed')),
  expires_at timestamptz not null,
  primary key(batch_id,reward_id)
);
create index if not exists idx_reservation_reward on reward_reservations(reward_id,state,expires_at);
create table if not exists reward_award_requests (
  id text primary key default gen_random_uuid()::text,
  program_id text not null references reward_programs(id) on delete restrict,
  user_id text not null references users(id) on delete restrict,
  source_kind text not null check(source_kind in ('manual_award','badge_award','campaign_award')),
  source_reference text not null,
  note text not null,
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  requested_by text not null references users(id) on delete restrict,
  reviewed_by text references users(id) on delete restrict,
  review_note text not null default '',
  batch_id text unique references reward_redemption_batches(id) on delete restrict,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique(program_id,user_id,source_reference)
);
create index if not exists idx_award_request_user on reward_award_requests(user_id);
create table if not exists reward_returns (
  id text primary key default gen_random_uuid()::text,
  batch_id text not null references reward_redemption_batches(id) on delete restrict,
  requested_by text not null references users(id) on delete restrict,
  reason text not null,
  status text not null default 'requested' check(status in ('requested','received','approved','rejected')),
  received_by text references users(id) on delete restrict,
  receipt_note text not null default '',
  received_at timestamptz,
  reviewed_by text references users(id) on delete restrict,
  review_note text not null default '',
  reviewed_at timestamptz,
  refunded_points integer not null default 0 check(refunded_points>=0),
  created_at timestamptz not null default now()
);
create index if not exists idx_returns_batch on reward_returns(batch_id);
create table if not exists reward_return_lines (
  id text primary key default gen_random_uuid()::text,
  return_id text not null references reward_returns(id) on delete restrict,
  item_id text not null references reward_redemption_items(id) on delete restrict,
  quantity integer not null check(quantity>0),
  received_quantity integer not null default 0 check(received_quantity>=0 and received_quantity<=quantity),
  condition text check(condition in ('restockable','damaged','external_unused','external_consumed')),
  restocked_at timestamptz,
  restocked_by text references users(id) on delete restrict,
  inspection_note text not null default '',
  unique(return_id,item_id)
);
create index if not exists idx_return_line_item on reward_return_lines(item_id);

create or replace function available_campus_points(p_user text) returns integer language sql as $$
  select u.points-coalesce((select sum(amount) from point_holds where user_id=p_user and state='active' and expires_at>now()),0)::integer from users u where u.id=p_user;
$$;
create or replace function reserved_reward_quantity(p_reward text) returns integer language sql as $$
  select coalesce(sum(quantity),0)::integer from reward_reservations where reward_id=p_reward and state='active' and expires_at>now();
$$;
create or replace function protect_reserved_points() returns trigger language plpgsql as $$
begin
  if NEW.points<coalesce((select sum(amount) from point_holds where user_id=NEW.id and state='active' and expires_at>now()),0) then raise exception 'POINTS_RESERVED'; end if;
  return NEW;
end; $$;
drop trigger if exists reserved_points_guard on users;
create trigger reserved_points_guard before update of points on users for each row execute function protect_reserved_points();
create or replace function protect_reserved_stock() returns trigger language plpgsql as $$
begin
  if NEW.stock is not null and NEW.stock<reserved_reward_quantity(NEW.id) then raise exception 'STOCK_RESERVED'; end if;
  return NEW;
end; $$;
drop trigger if exists reserved_stock_guard on rewards;
create trigger reserved_stock_guard before update of stock on rewards for each row execute function protect_reserved_stock();
create or replace function release_reward_reservations() returns trigger language plpgsql as $$
begin
  if NEW.status in ('expired','cancelled','rejected','revoked','suspended') then
    update point_holds set state='released' where batch_id=NEW.id and state='active';
    update reward_reservations set state='released' where batch_id=NEW.id and state='active';
  end if;
  return NEW;
end; $$;
drop trigger if exists release_batch_reservations on reward_redemption_batches;
create trigger release_batch_reservations after update of status on reward_redemption_batches for each row execute function release_reward_reservations();
-- Old QR requests had no reservations. Expire them once, preserving completed history.
update reward_redemption_batches b set status='expired',updated_at=now() where status='pending' and not exists(select 1 from point_holds h where h.batch_id=b.id);

create or replace function reserve_campus_reward(p_student text,p_items jsonb,p_ttl integer default 15,p_source text default 'points_redemption',p_reference text default '',p_program text default null,p_actor text default null,p_pickup text default null,p_note text default '')
returns jsonb language plpgsql as $$
declare v_user users%rowtype; v_reward rewards%rowtype; v_item jsonb; v_quantity integer; v_total integer:=0; v_id text:=gen_random_uuid()::text; v_expiry timestamptz:=now()+make_interval(mins=>least(43200,greatest(1,p_ttl))); v_each integer; v_fingerprint text; v_location text; v_balance integer;
begin
  perform pg_advisory_xact_lock_shared(737418299419);
  if exists(select 1 from inventory_runtime where id='main' and mode='counting') then raise exception 'INVENTORY_CUTOVER_IN_PROGRESS'; end if;
  if inventory_active() then
    select inventory_location_id into v_location from bins where id=p_pickup;
    if v_location is null then raise exception 'INVENTORY_LOCATION_REQUIRED'; end if;
  end if;
  v_fingerprint:=encode(digest(jsonb_build_object('items',p_items,'pickup',p_pickup,'program',p_program)::text,'sha256'),'hex');
  select * into v_user from users where id=p_student for update;
  if not found or v_user.status<>'active' or v_user.role='admin' or (p_source='points_redemption' and v_user.role<>'student') then raise exception 'INVALID_REWARD_RECIPIENT'; end if;
  if p_source not in ('points_redemption','manual_award','badge_award','campaign_award') then raise exception 'INVALID_REWARD_SOURCE'; end if;
  if p_source<>'points_redemption' and not exists(select 1 from users where id=p_actor and role='admin' and status='active') then raise exception 'INVALID_REDEMPTION_ACTOR'; end if;
  if p_source<>'points_redemption' and p_actor=p_student then raise exception 'SELF_REDEMPTION_FORBIDDEN'; end if;
  if p_reference<>'' and exists(select 1 from reward_redemption_batches where source_kind=p_source and source_reference=p_reference and student_id=p_student) then
    select id into v_id from reward_redemption_batches where source_kind=p_source and source_reference=p_reference and student_id=p_student;
    if (select request_fingerprint from reward_redemption_batches where id=v_id)<>v_fingerprint then raise exception 'CLIENT_REQUEST_CONFLICT'; end if;
    return (select jsonb_build_object('id',id,'qrToken',qr_token,'status',status,'expiresAt',expires_at,'totalPoints',total_cost_points,'studentId',student_id,'pickupBinId',pickup_bin_id,'sourceKind',source_kind,'duplicate',true) from reward_redemption_batches where id=v_id);
  end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>100 then raise exception 'REWARD_ITEMS_REQUIRED'; end if;
  update reward_redemption_batches set status='expired',updated_at=now() where student_id=p_student and status='pending' and expires_at<=now();
  if p_source='points_redemption' and exists(select 1 from reward_redemption_batches where student_id=p_student and status='pending' and source_kind='points_redemption') then raise exception 'ACTIVE_REWARD_BATCH_EXISTS'; end if;
  if p_pickup is not null and not exists(select 1 from bins where id=p_pickup and status in ('active','full')) then raise exception 'INVALID_STATION'; end if;
  insert into reward_redemption_batches(id,student_id,qr_token,expires_at,source_kind,source_reference,program_id,pickup_bin_id,granted_by,grant_note,request_fingerprint,inventory_location_id)
  values(v_id,p_student,'ECL-REWARD-'||replace(gen_random_uuid()::text,'-',''),v_expiry,p_source,p_reference,p_program,p_pickup,p_actor,p_note,v_fingerprint,v_location);
  for v_item in select value from jsonb_array_elements(p_items) order by value->>'rewardId' loop
    if jsonb_typeof(v_item->'quantity') is distinct from 'number' or (v_item->>'quantity') !~ '^[1-9][0-9]*$' then raise exception 'INVALID_REWARD_QUANTITY'; end if;
    begin v_quantity:=(v_item->>'quantity')::integer; exception when numeric_value_out_of_range then raise exception 'INVALID_REWARD_QUANTITY'; end;
    if v_quantity<1 or v_quantity>1000000 then raise exception 'INVALID_REWARD_QUANTITY'; end if;
    select * into v_reward from rewards where id=v_item->>'rewardId' and status='active' for update;
    if not found then raise exception 'REWARD_NOT_FOUND'; end if;
    if exists(select 1 from reward_redemption_items where batch_id=v_id and reward_id=v_reward.id) then raise exception 'DUPLICATE_REWARD_ITEM'; end if;
    if v_reward.stock is not null and v_reward.stock-reserved_reward_quantity(v_reward.id)<v_quantity then raise exception 'REWARD_OUT_OF_STOCK'; end if;
    if inventory_active() then
      perform inventory_assert_writable(v_location,v_reward.id);
      if v_reward.stock is null and v_reward.fulfillment_kind<>'service' then raise exception 'INVENTORY_UNTRACKED_STOCK'; end if;
      if v_reward.stock is not null then
        select usable into v_balance from inventory_balances where location_id=v_location and reward_id=v_reward.id for update;
        if coalesce(v_balance,0)-inventory_reserved(v_location,v_reward.id)<v_quantity then raise exception 'INVENTORY_INSUFFICIENT'; end if;
      end if;
    end if;
    v_each:=case when p_source='points_redemption' then v_reward.cost_points else 0 end;
    if v_each::bigint*v_quantity>2147483647-v_total then raise exception 'REWARD_TOTAL_INVALID'; end if;
    insert into reward_redemption_items(id,batch_id,reward_id,reward_title,quantity,points_each,points_total,fulfillment_kind) values(gen_random_uuid()::text,v_id,v_reward.id,v_reward.title,v_quantity,v_each,v_each*v_quantity,v_reward.fulfillment_kind);
    insert into reward_reservations(batch_id,reward_id,quantity,state,expires_at,inventory_location_id) values(v_id,v_reward.id,v_quantity,'active',v_expiry,v_location);
    v_total:=v_total+v_each*v_quantity;
  end loop;
  if available_campus_points(p_student)<v_total then raise exception 'INSUFFICIENT_POINTS'; end if;
  insert into point_holds(batch_id,user_id,amount,state,expires_at) values(v_id,p_student,v_total,'active',v_expiry);
  update reward_redemption_batches set total_cost_points=v_total where id=v_id;
  return (select jsonb_build_object('id',id,'qrToken',qr_token,'status',status,'expiresAt',expires_at,'totalPoints',total_cost_points,'studentId',student_id,'pickupBinId',pickup_bin_id,'sourceKind',source_kind) from reward_redemption_batches where id=v_id);
end; $$;
create or replace function create_reward_redemption_batch(p_student_id text,p_items jsonb,p_ttl_minutes integer default 15) returns jsonb language sql as $$
  select reserve_campus_reward(p_student_id,p_items,p_ttl_minutes);
$$;
create or replace function scan_reward_redemption_batch(p_qr_token text,p_actor_id text) returns jsonb language plpgsql as $$
declare v_batch reward_redemption_batches%rowtype; v_user users%rowtype; v_owner text; v_points integer; v_item record;
begin
  perform pg_advisory_xact_lock_shared(737418299419);
  if exists(select 1 from inventory_runtime where id='main' and mode='counting') then raise exception 'INVENTORY_CUTOVER_IN_PROGRESS'; end if;
  select student_id into v_owner from reward_redemption_batches where qr_token=p_qr_token;
  if v_owner is null then raise exception 'REWARD_BATCH_NOT_FOUND'; end if;
  select * into v_user from users where id=v_owner for update;
  select * into v_batch from reward_redemption_batches where qr_token=p_qr_token for update;
  if not found then raise exception 'REWARD_BATCH_NOT_FOUND'; end if;
  if v_user.status<>'active' or v_user.role='admin' or (v_batch.source_kind='points_redemption' and v_user.role<>'student') then raise exception 'INVALID_REWARD_RECIPIENT'; end if;
  if not has_campus_permission(p_actor_id,'reward.fulfill',v_batch.pickup_bin_id) then raise exception 'INVALID_REDEMPTION_ACTOR'; end if;
  if p_actor_id=v_owner then raise exception 'SELF_REDEMPTION_FORBIDDEN'; end if;
  if v_batch.status<>'pending' then raise exception 'REWARD_BATCH_ALREADY_PROCESSED'; end if;
  if v_batch.program_id is not null and not exists(select 1 from reward_programs where id=v_batch.program_id and status in ('active','paused') and ends_at>now()) then raise exception 'PROGRAM_OUTSIDE_WINDOW'; end if;
  if v_batch.source_kind='badge_award' and not exists(select 1 from reward_award_requests r join recognition_awards a on a.id=split_part(r.source_reference,':',1) where r.id=v_batch.source_reference and a.status='issued' and a.expires_at>now()) then raise exception 'BADGE_BENEFIT_INELIGIBLE'; end if;

  if v_batch.expires_at<=now() then
    update reward_redemption_batches set status='expired',updated_at=now() where id=v_batch.id;
    return jsonb_build_object('error','REWARD_BATCH_EXPIRED','id',v_batch.id,'status','expired');
  end if;
  select amount into v_points from point_holds where batch_id=v_batch.id and state='active' for update;
  if not found or v_user.points<v_points then raise exception 'INSUFFICIENT_POINTS'; end if;
  for v_item in select i.*,r.stock from reward_redemption_items i join rewards r on r.id=i.reward_id where i.batch_id=v_batch.id order by i.reward_id for update of r loop
    if not exists(select 1 from reward_reservations where batch_id=v_batch.id and reward_id=v_item.reward_id and state='active' and quantity=v_item.quantity and expires_at>now()) then raise exception 'REWARD_RESERVATION_MISSING'; end if;
    if inventory_active() then
      perform inventory_assert_writable(v_batch.inventory_location_id,v_item.reward_id);
      if not exists(select 1 from reward_reservations where batch_id=v_batch.id and reward_id=v_item.reward_id and inventory_location_id=v_batch.inventory_location_id) then raise exception 'REWARD_RESERVATION_MISSING'; end if;
      perform 1 from inventory_balances where location_id=v_batch.inventory_location_id and reward_id=v_item.reward_id for update;
    end if;
    if v_item.stock is not null and v_item.stock<v_item.quantity then raise exception 'REWARD_OUT_OF_STOCK'; end if;
  end loop;
  update point_holds set state='consumed' where batch_id=v_batch.id;
  update reward_reservations set state='consumed' where batch_id=v_batch.id;
  update users set points=points-v_points,updated_at=now() where id=v_owner;
  perform set_config('ecoloop.stock_kind','redemption',true); perform set_config('ecoloop.stock_reference',v_batch.id,true);
  if inventory_active() then
    for v_item in select i.* from reward_redemption_items i join rewards r on r.id=i.reward_id where i.batch_id=v_batch.id and r.stock is not null order by i.reward_id loop
      perform inventory_move(v_batch.inventory_location_id,v_item.reward_id,-v_item.quantity,0,'redemption',v_batch.id,'Ban giao qua',p_actor_id);
    end loop;
  else
  update rewards r set stock=case when r.stock is null then null else r.stock-i.quantity end,updated_at=now() from reward_redemption_items i where i.batch_id=v_batch.id and r.id=i.reward_id;
  end if;
  update reward_redemption_batches set status='fulfilled',scanned_by=p_actor_id,scanned_at=now(),fulfilled_at=now(),updated_at=now() where id=v_batch.id;
  if v_points>0 then
    insert into point_history(user_id,class,bin_group,action,points,source,description,status,reference_type,reference_id) values(v_owner,'reward','Đổi thưởng','Đổi phần thưởng',-v_points,'reward_redemption','Trừ điểm khi bàn giao quà','confirmed','reward_redemption_batch',v_batch.id);
  end if;
  return jsonb_build_object('id',v_batch.id,'status','fulfilled','pointsSpent',v_points,'studentId',v_owner);
end; $$;
create or replace function finalize_reward_redemption_batch(p_batch_id text,p_actor_id text,p_status text,p_note text default '') returns jsonb language plpgsql as $$
declare v_batch reward_redemption_batches%rowtype; v_owner text;
begin
  perform pg_advisory_xact_lock_shared(737418299419);
  if exists(select 1 from inventory_runtime where id='main' and mode='counting') then raise exception 'INVENTORY_CUTOVER_IN_PROGRESS'; end if;
  if not exists(select 1 from users where id=p_actor_id and role='admin' and status='active') then raise exception 'INVALID_REDEMPTION_ACTOR'; end if;
  select student_id into v_owner from reward_redemption_batches where id=p_batch_id;
  perform 1 from users where id=v_owner for update;
  select * into v_batch from reward_redemption_batches where id=p_batch_id for update;
  if not found then raise exception 'REWARD_BATCH_NOT_FOUND'; end if;
  if p_status='fulfilled' then return scan_reward_redemption_batch(v_batch.qr_token,p_actor_id); end if;
  if p_status not in ('expired','cancelled') then raise exception 'INVALID_REDEMPTION_STATUS'; end if;
  if v_batch.status in ('fulfilled','partially_returned','returned') then raise exception 'RETURN_PROCESS_REQUIRED'; end if;
  if v_batch.status<>'pending' then raise exception 'INVALID_REDEMPTION_STATUS'; end if;
  update reward_redemption_batches set status=p_status,grant_note=grant_note||' — '||coalesce(p_note,''),updated_at=now() where id=p_batch_id;
  return jsonb_build_object('id',p_batch_id,'status',p_status,'studentId',v_owner);
end; $$;
do $$ declare t text; begin
  foreach t in array array['reward_programs','reward_award_requests','point_holds','reward_reservations','reward_returns','reward_return_lines'] loop
    execute format('drop trigger if exists integrity_audit on %I',t);
    execute format('create trigger integrity_audit after insert or update or delete on %I for each row execute function record_audit_change()',t);
  end loop;
end; $$;

-- Versioned recognition, immutable evidence and period snapshots.
create table if not exists recognition_evidence (
 id bigint generated always as identity primary key,
 user_id text not null references users(id) on delete restrict,
 point_history_id bigint not null unique references point_history(id) on delete restrict,
 source_kind text not null check(source_kind in ('qr_submission','mission_reward')),
 source_id text not null, points integer not null check(points>=0), occurred_at timestamptz not null,
 status text not null default 'valid' check(status in ('valid','void')),
 review_reason text not null default '',reviewed_by text references users(id) on delete restrict
);
create index if not exists idx_recognition_evidence_user_time on recognition_evidence(user_id,occurred_at) where status='valid';
create or replace function capture_recognition_evidence() returns trigger language plpgsql as $$
begin
 if NEW.points>0 and NEW.source in ('qr_submission','mission_reward') then
   insert into recognition_evidence(user_id,point_history_id,source_kind,source_id,points,occurred_at)
   values(NEW.user_id,NEW.id,NEW.source,coalesce(NEW.submission_id,NEW.reference_id),NEW.points,NEW.timestamp) on conflict(point_history_id) do nothing;
 end if; return NEW;
end; $$;
drop trigger if exists recognition_evidence_capture on point_history;
create trigger recognition_evidence_capture after insert on point_history for each row execute function capture_recognition_evidence();
insert into recognition_evidence(user_id,point_history_id,source_kind,source_id,points,occurred_at)
select user_id,id,source,coalesce(submission_id,reference_id),points,timestamp from point_history where points>0 and source in ('qr_submission','mission_reward') on conflict(point_history_id) do nothing;
create table if not exists recognition_definitions (
 id text primary key default gen_random_uuid()::text, code text not null,version integer not null check(version>0),
 title text not null,metric text not null check(metric in ('points','submissions','shifts')),
 threshold integer not null check(threshold>0),valid_days integer not null check(valid_days between 1 and 3650),
 status text not null default 'published' check(status in ('published','retired')),
 created_by text not null references users(id) on delete restrict,created_at timestamptz not null default now(),unique(code,version)
);
create table if not exists recognition_periods (
 id text primary key default gen_random_uuid()::text,title text not null,starts_at timestamptz not null,ends_at timestamptz not null,
 status text not null default 'open' check(status in ('open','closed')),created_by text not null references users(id) on delete restrict,
 closed_by text references users(id) on delete restrict,closed_at timestamptz,check(ends_at>starts_at)
);
create table if not exists recognition_period_scores (
 period_id text not null references recognition_periods(id) on delete restrict,user_id text not null references users(id) on delete restrict,
 points integer not null,submissions integer not null,shifts integer not null,rank integer not null,evidence jsonb not null,primary key(period_id,user_id)
);
create index if not exists idx_period_scores_user on recognition_period_scores(user_id,period_id);
create table if not exists recognition_awards (
 id text primary key default gen_random_uuid()::text,user_id text not null references users(id) on delete restrict,
 definition_id text not null references recognition_definitions(id) on delete restrict,period_id text not null references recognition_periods(id) on delete restrict,
 status text not null default 'issued' check(status in ('issued','suspended','revoked','expired')),
 evidence jsonb not null,score integer not null,criteria_snapshot jsonb not null,
 issued_by text not null references users(id) on delete restrict,issued_at timestamptz not null default now(),expires_at timestamptz not null,
 reason text not null,changed_by text references users(id) on delete restrict,changed_at timestamptz,
 supersedes text unique references recognition_awards(id) on delete restrict,
 reference text not null unique,verification_code text not null unique default replace(gen_random_uuid()::text,'-',''),
 public_visible boolean not null default false
);
create index if not exists idx_recognition_awards_user on recognition_awards(user_id,period_id);
create unique index if not exists idx_active_recognition_award on recognition_awards(user_id,definition_id,period_id) where status in ('issued','suspended');
create table if not exists recognition_benefits (
 id text primary key default gen_random_uuid()::text,definition_id text not null references recognition_definitions(id) on delete restrict,
 program_id text not null references reward_programs(id) on delete restrict,created_by text not null references users(id) on delete restrict,
 created_at timestamptz not null default now(),unique(definition_id,program_id)
);
create table if not exists benefit_reconciliations (
 id text primary key default gen_random_uuid()::text,batch_id text not null unique references reward_redemption_batches(id) on delete restrict,
 user_id text not null references users(id) on delete restrict,reason text not null,created_by text not null references users(id) on delete restrict,
 status text not null default 'open' check(status in ('open','returned','waived')),resolution text not null default '',
 reviewed_by text references users(id) on delete restrict,reviewed_at timestamptz,created_at timestamptz not null default now()
);
create index if not exists idx_benefit_reconciliation_user on benefit_reconciliations(user_id,status);
create table if not exists lifecycle_bulk_jobs (
 id text primary key default gen_random_uuid()::text,reference text not null unique,kind text not null check(kind in ('recognition','reward')),
 payload jsonb not null,created_by text not null references users(id) on delete restrict,created_at timestamptz not null default now()
);
create table if not exists lifecycle_bulk_results (
 job_id text not null references lifecycle_bulk_jobs(id) on delete restrict,user_id text not null references users(id) on delete restrict,
 status text not null default 'pending' check(status in ('pending','success','failed')),resource_id text,result text not null default '',
 attempts integer not null default 0,primary key(job_id,user_id)
);
create index if not exists idx_bulk_result_user on lifecycle_bulk_results(user_id);
create or replace function protect_recognition_snapshot() returns trigger language plpgsql as $$
begin
 if TG_OP='DELETE' then raise exception 'IMMUTABLE_RECOGNITION_RECORD'; end if;
 if TG_TABLE_NAME='recognition_definitions' and (to_jsonb(OLD)-'status') is distinct from (to_jsonb(NEW)-'status') then raise exception 'IMMUTABLE_RECOGNITION_RECORD'; end if;
 if TG_TABLE_NAME='recognition_awards' and (to_jsonb(OLD)-array['status','reason','changed_by','changed_at','public_visible']) is distinct from (to_jsonb(NEW)-array['status','reason','changed_by','changed_at','public_visible']) then raise exception 'IMMUTABLE_RECOGNITION_RECORD'; end if;
 if TG_TABLE_NAME in ('recognition_period_scores','recognition_benefits') then raise exception 'IMMUTABLE_RECOGNITION_RECORD'; end if;
 if TG_TABLE_NAME='recognition_evidence' and (to_jsonb(OLD)-array['status','review_reason','reviewed_by']) is distinct from (to_jsonb(NEW)-array['status','review_reason','reviewed_by']) then raise exception 'IMMUTABLE_RECOGNITION_RECORD'; end if;
 return NEW;
end; $$;
do $$ declare t text; begin
 foreach t in array array['recognition_definitions','recognition_awards','recognition_period_scores','recognition_benefits','recognition_evidence'] loop
  execute format('drop trigger if exists immutable_recognition on %I',t);
  execute format('create trigger immutable_recognition before update or delete on %I for each row execute function protect_recognition_snapshot()',t);
 end loop;
 foreach t in array array['recognition_definitions','recognition_periods','recognition_awards','recognition_benefits','recognition_evidence','recognition_period_scores','benefit_reconciliations','lifecycle_bulk_jobs','lifecycle_bulk_results'] loop
  execute format('drop trigger if exists integrity_audit on %I',t);
  execute format('create trigger integrity_audit after insert or update or delete on %I for each row execute function record_audit_change()',t);
 end loop;
end; $$;


-- P4: per-location inventory. Cutover is explicit; no physical locations are inferred.
create table if not exists inventory_runtime(id text primary key check(id='main'), mode text not null default 'preparing' check(mode in ('preparing','counting','active')),activated_by text references users(id),activated_at timestamptz,reason text not null default '');
alter table inventory_runtime drop constraint if exists inventory_runtime_mode_check;
alter table inventory_runtime add constraint inventory_runtime_mode_check check(mode in ('preparing','counting','active'));
insert into inventory_runtime(id) values('main') on conflict do nothing;
create or replace function inventory_active() returns boolean language sql stable as $$ select coalesce((select mode='active' from inventory_runtime where id='main'),false); $$;
create table if not exists inventory_locations(id text primary key default gen_random_uuid()::text,code text not null unique,name text not null,address text not null default '',kind text not null check(kind in ('warehouse','pickup')),status text not null default 'active' check(status in ('active','paused','closed')),created_by text not null references users(id),created_at timestamptz not null default now());
alter table inventory_locations drop constraint if exists inventory_locations_status_check;
alter table inventory_locations add constraint inventory_locations_status_check check(status in ('active','paused','closed'));
alter table bins add column if not exists inventory_location_id text references inventory_locations(id) on delete restrict;
create index if not exists idx_bin_inventory_location on bins(inventory_location_id);
alter table permission_grants add column if not exists inventory_location_id text references inventory_locations(id) on delete restrict;
alter table permission_grants drop constraint if exists permission_grants_permission_check;
alter table permission_grants add constraint permission_grants_permission_check check(permission in ('contribution.verify','reward.fulfill','inventory.view','inventory.receive','inventory.dispatch','inventory.transfer.request','inventory.transfer.approve','inventory.count','inventory.adjust.approve'));
alter table permission_grants drop constraint if exists permission_grants_inventory_scope;
alter table permission_grants add constraint permission_grants_inventory_scope check(inventory_location_id is null or bin_id is null);
create index if not exists idx_grant_inventory on permission_grants(inventory_location_id,user_id,permission);
create table if not exists inventory_balances(location_id text not null references inventory_locations(id),reward_id text not null references rewards(id),usable integer not null default 0 check(usable>=0),quarantine integer not null default 0 check(quarantine>=0),updated_at timestamptz not null default now(),primary key(location_id,reward_id));
create index if not exists idx_inventory_reward on inventory_balances(reward_id,location_id);
create table if not exists inventory_openings(id text primary key default gen_random_uuid()::text,location_id text not null references inventory_locations(id),reward_id text not null references rewards(id),quantity integer not null check(quantity>=0),declared_total integer not null check(declared_total>=0),reference text not null unique,reason text not null,created_by text not null references users(id),created_at timestamptz not null default now(),cancelled boolean not null default false);
alter table inventory_openings add column if not exists cancelled boolean not null default false;
alter table inventory_openings drop constraint if exists inventory_openings_location_id_reward_id_key;
create unique index if not exists idx_inventory_opening_active on inventory_openings(location_id,reward_id) where not cancelled;
create table if not exists inventory_movements(id bigint generated always as identity primary key,location_id text not null references inventory_locations(id),reward_id text not null references rewards(id),usable_delta integer not null,quarantine_delta integer not null,usable_after integer not null,quarantine_after integer not null,kind text not null,reference text not null,reason text not null,actor_id text references users(id),created_at timestamptz not null default now(),unique(location_id,reward_id,kind,reference));
create index if not exists idx_inventory_movement_history on inventory_movements(location_id,id desc);
create index if not exists idx_inventory_movement_reward on inventory_movements(reward_id,id desc);
create table if not exists inventory_transfers(id text primary key default gen_random_uuid()::text,source_id text not null references inventory_locations(id),destination_id text not null references inventory_locations(id),reference text not null unique,status text not null default 'submitted' check(status in ('submitted','approved','dispatched','partially_received','received','closed','cancelled')),expires_at timestamptz not null,requested_by text not null references users(id),approved_by text references users(id),dispatched_by text references users(id),closed_by text references users(id),reason text not null,close_reason text not null default '',created_at timestamptz not null default now(),check(source_id<>destination_id));
create index if not exists idx_transfer_source on inventory_transfers(source_id,status);
create index if not exists idx_transfer_destination on inventory_transfers(destination_id,status);
create table if not exists inventory_transfer_lines(id text primary key default gen_random_uuid()::text,transfer_id text not null references inventory_transfers(id),reward_id text not null references rewards(id),quantity integer not null check(quantity>0),received_good integer not null default 0 check(received_good>=0),received_damaged integer not null default 0 check(received_damaged>=0),written_off integer not null default 0 check(written_off>=0),unique(transfer_id,reward_id),check(received_good+received_damaged+written_off<=quantity));
create index if not exists idx_transfer_line_reward on inventory_transfer_lines(reward_id);
create table if not exists inventory_transfer_receipts(id text primary key default gen_random_uuid()::text,transfer_id text not null references inventory_transfers(id),received_by text not null references users(id),reason text not null,created_at timestamptz not null default now());
create index if not exists idx_transfer_receipt_transfer on inventory_transfer_receipts(transfer_id);
create table if not exists inventory_transfer_receipt_lines(receipt_id text not null references inventory_transfer_receipts(id),line_id text not null references inventory_transfer_lines(id),good integer not null check(good>=0),damaged integer not null check(damaged>=0),primary key(receipt_id,line_id),check(good+damaged>0));
create index if not exists idx_receipt_source_line on inventory_transfer_receipt_lines(line_id);
create table if not exists inventory_stocktakes(id text primary key default gen_random_uuid()::text,location_id text not null references inventory_locations(id),reward_id text not null references rewards(id),status text not null default 'counting' check(status in ('counting','approved','cancelled','interrupted')),expected_usable integer not null,expected_quarantine integer not null,counted_usable integer check(counted_usable>=0),counted_quarantine integer check(counted_quarantine>=0),counted_by text not null references users(id),reviewed_by text references users(id),expires_at timestamptz not null default now()+interval '4 hours',reason text not null,review_reason text not null default '',created_at timestamptz not null default now());
create index if not exists idx_stocktake_freeze on inventory_stocktakes(location_id,reward_id,status,expires_at);
alter table reward_redemption_batches add column if not exists inventory_location_id text references inventory_locations(id);
alter table reward_reservations add column if not exists inventory_location_id text references inventory_locations(id);
create index if not exists idx_inventory_reservation on reward_reservations(inventory_location_id,reward_id,state,expires_at);
alter table reward_return_lines add column if not exists inventory_location_id text references inventory_locations(id);
alter table reward_return_lines add column if not exists good_quantity integer;
alter table reward_return_lines add column if not exists damaged_quantity integer;
alter table reward_return_lines add column if not exists inventory_received_at timestamptz;
create or replace function inventory_can(p_user text,p_permission text,p_location text) returns boolean language plpgsql as $$
begin
 if exists(select 1 from users where id=p_user and status='active' and role='admin') then return true; end if;
 if not exists(select 1 from users where id=p_user and status='active' and (role<>'student' or (nullif(student_code,'') is not null and nullif(faculty_code,'') is not null and nullif(phone_number,'') is not null))) then return false; end if;
 perform 1 from permission_grants g where g.user_id=p_user and g.permission=p_permission and g.status='active' and g.starts_at<=now() and (g.ends_at is null or g.ends_at>now()) and
 (g.inventory_location_id=p_location or (p_permission='reward.fulfill' and g.inventory_location_id is null and (g.bin_id is null or exists(select 1 from bins b where b.id=g.bin_id and b.inventory_location_id=p_location)))) order by g.id limit 1 for share;
 return found;
end; $$;
create or replace function inventory_reserved(p_location text,p_reward text) returns integer language sql as $$
 select (coalesce((select sum(quantity) from reward_reservations where inventory_location_id=p_location and reward_id=p_reward and state='active' and expires_at>now()),0)+coalesce((select sum(l.quantity) from inventory_transfer_lines l join inventory_transfers t on t.id=l.transfer_id where t.source_id=p_location and l.reward_id=p_reward and t.status in ('submitted','approved') and t.expires_at>now()),0))::integer;
$$;
create or replace function inventory_assert_writable(p_location text,p_reward text) returns void language plpgsql as $$
begin
 if not exists(select 1 from inventory_locations where id=p_location and status='active') then raise exception 'INVENTORY_LOCATION_REQUIRED'; end if;
 if exists(select 1 from inventory_stocktakes where location_id=p_location and reward_id=p_reward and status='counting' and expires_at>now()) then raise exception 'INVENTORY_COUNTING'; end if;
end; $$;
create or replace function inventory_move(p_location text,p_reward text,p_usable integer,p_quarantine integer,p_kind text,p_reference text,p_reason text,p_actor text) returns void language plpgsql as $$
declare b inventory_balances%rowtype; previous_flag text;
begin
 perform 1 from rewards where id=p_reward for update;
 perform inventory_assert_writable(p_location,p_reward);
 insert into inventory_balances(location_id,reward_id) values(p_location,p_reward) on conflict do nothing;
 select * into b from inventory_balances where location_id=p_location and reward_id=p_reward for update;
 if exists(select 1 from inventory_movements where location_id=p_location and reward_id=p_reward and kind=p_kind and reference=p_reference) then
  if exists(select 1 from inventory_movements where location_id=p_location and reward_id=p_reward and kind=p_kind and reference=p_reference and (usable_delta<>p_usable or quarantine_delta<>p_quarantine)) then raise exception 'CLIENT_REQUEST_CONFLICT'; end if;
  return;
 end if;
 if b.usable+p_usable<inventory_reserved(p_location,p_reward) or b.quarantine+p_quarantine<0 then raise exception 'INVENTORY_INSUFFICIENT'; end if;
 update inventory_balances set usable=usable+p_usable,quarantine=quarantine+p_quarantine,updated_at=now() where location_id=p_location and reward_id=p_reward returning * into b;
 insert into inventory_movements(location_id,reward_id,usable_delta,quarantine_delta,usable_after,quarantine_after,kind,reference,reason,actor_id) values(p_location,p_reward,p_usable,p_quarantine,b.usable,b.quarantine,p_kind,p_reference,p_reason,p_actor);
 if inventory_active() then
  previous_flag:=coalesce(current_setting('ecoloop.inventory_write',true),'');
  perform set_config('ecoloop.inventory_write','on',true);
  update rewards set stock=(select coalesce(sum(usable),0)::integer from inventory_balances where reward_id=p_reward),updated_at=now() where id=p_reward;
  perform set_config('ecoloop.inventory_write',previous_flag,true);
 end if;
end; $$;
create or replace function protect_reserved_stock() returns trigger language plpgsql as $$
begin
 if exists(select 1 from inventory_runtime where id='main' and mode='counting') and NEW.stock is distinct from OLD.stock then raise exception 'INVENTORY_CUTOVER_IN_PROGRESS'; end if;
 if inventory_active() and NEW.stock is distinct from OLD.stock and coalesce(current_setting('ecoloop.inventory_write',true),'')<>'on' then raise exception 'INVENTORY_LOCATION_REQUIRED'; end if;
 if NEW.stock is not null and NEW.stock<reserved_reward_quantity(NEW.id) then raise exception 'STOCK_RESERVED'; end if;
 return NEW;
end; $$;
create or replace function immutable_inventory_record() returns trigger language plpgsql as $$
begin
 if TG_TABLE_NAME='inventory_openings' and TG_OP='UPDATE' and not (to_jsonb(OLD)->>'cancelled')::boolean and (to_jsonb(NEW)->>'cancelled')::boolean and (to_jsonb(OLD)-'cancelled')=(to_jsonb(NEW)-'cancelled') then return NEW; end if;
 raise exception 'IMMUTABLE_INVENTORY_RECORD'; end; $$;
create or replace function inventory_bin_mapping_guard() returns trigger language plpgsql as $$
begin
 if OLD.inventory_location_id is not null and NEW.inventory_location_id is distinct from OLD.inventory_location_id then raise exception 'INVENTORY_MAPPING_IMMUTABLE'; end if;
 return NEW;
end; $$;
drop trigger if exists inventory_bin_mapping on bins;
create trigger inventory_bin_mapping before update of inventory_location_id on bins for each row execute function inventory_bin_mapping_guard();
do $$ declare t text; begin
 foreach t in array array['inventory_locations','inventory_balances','inventory_openings','inventory_movements','inventory_runtime','inventory_transfers','inventory_transfer_lines','inventory_transfer_receipts','inventory_transfer_receipt_lines','inventory_stocktakes'] loop
  execute format('drop trigger if exists integrity_audit on %I',t);
  execute format('create trigger integrity_audit after insert or update or delete on %I for each row execute function record_audit_change()',t);
 end loop;
 foreach t in array array['inventory_movements','inventory_openings','inventory_transfer_receipts','inventory_transfer_receipt_lines'] loop
  execute format('drop trigger if exists immutable_inventory on %I',t);
  execute format('create trigger immutable_inventory before update or delete on %I for each row execute function immutable_inventory_record()',t);
 end loop;
end; $$;


-- P4: a durable projection of work; domain tables remain authoritative.
create table if not exists work_queue_policies(step text primary key,hours integer not null check(hours between 1 and 720),priority integer not null default 2 check(priority between 1 and 3));
insert into work_queue_policies(step,hours,priority) values('approve_award',48,2),('receive_return',24,2),('approve_return',24,2),('restock_return',24,2),('review_appeal',72,2),('review_risk',24,1),('review_legacy',72,1),('review_expiring',168,2),('review_expired',24,1),('reconcile_benefit',48,1),('approve_transfer',24,2),('dispatch_transfer',24,2),('receive_transfer',24,2),('reconcile_transfer',24,1),('close_transfer',24,2),('record_count',4,2),('approve_count',4,2) on conflict do nothing;
create table if not exists work_items(id text primary key default gen_random_uuid()::text,source_type text not null,source_id text not null,step text not null,title text not null,required_permission text not null,location_id text references inventory_locations(id),subject_id text references users(id),excluded_users text[] not null default '{}',href text not null,status text not null default 'open' check(status in ('open','in_progress','waiting','blocked','resolved','cancelled')),assignee_id text references users(id),due_at timestamptz not null,priority integer not null default 2 check(priority between 1 and 3),version integer not null default 1,acknowledged_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(source_type,source_id,step));
create index if not exists idx_work_open_due on work_items(status,due_at,id);
create index if not exists idx_work_assignee_due on work_items(assignee_id,status,due_at,id);
create index if not exists idx_work_location_due on work_items(location_id,status,due_at,id);
create table if not exists work_item_events(id bigint generated always as identity primary key,work_id text not null references work_items(id),actor_id text references users(id),action text not null,reason text not null,data jsonb not null default '{}',created_at timestamptz not null default now());
create index if not exists idx_work_events on work_item_events(work_id,id);
create table if not exists work_queue_events(id bigint generated always as identity primary key,source_type text not null,source_id text not null,processed_at timestamptz,created_at timestamptz not null default now(),unique(source_type,source_id));
alter table client_requests drop constraint if exists client_requests_kind_check;
alter table client_requests add constraint client_requests_kind_check check(kind in ('submission','feedback','inventory-receipt','inventory-relocate') or kind like 'transfer-%');
create index if not exists idx_work_pending_events on work_queue_events(id) where processed_at is null;
create table if not exists work_item_notices(work_id text not null references work_items(id),stage text not null,recipient_id text not null references users(id),due_at timestamptz not null,created_at timestamptz not null default now(),primary key(work_id,stage,recipient_id,due_at));
create or replace function queue_work_change() returns trigger language plpgsql as $$
declare d jsonb; begin
 d:=case when TG_OP='DELETE' then to_jsonb(OLD) else to_jsonb(NEW) end;
 insert into work_queue_events(source_type,source_id) values(TG_TABLE_NAME,d->>'id') on conflict(source_type,source_id) do update set processed_at=null;
 return null;
end; $$;
create or replace view work_source_rows as
 select 'award'::text as source_type,a.id as source_id,'approve_award'::text as step,'Duyệt đề nghị thưởng'::text as title,'admin'::text as required_permission,b.inventory_location_id as location_id,a.user_id as subject_id,array_remove(array[a.user_id,case when p.requires_second_approval then a.requested_by else null end],null) as excluded_users,a.created_at,'/lifecycle?section=rewards&focus='||a.id as href
 from reward_award_requests a join reward_programs p on p.id=a.program_id left join bins b on b.id=p.pickup_bin_id where a.status='pending'
 union all select 'return',r.id,case when r.status='requested' then 'receive_return' else 'approve_return' end,case when r.status='requested' then 'Tiếp nhận hàng trả' else 'Duyệt hoàn điểm' end,case when r.status='requested' and b.inventory_location_id is not null and inventory_active() then 'inventory.receive' else 'admin' end,b.inventory_location_id,b.student_id,array[b.student_id],coalesce(r.received_at,r.created_at),'/lifecycle?section=returns&focus='||r.id from reward_returns r join reward_redemption_batches b on b.id=r.batch_id where r.status in ('requested','received')
 union all select 'return_line',l.id,'restock_return','Kiểm nhận nhập lại tồn','admin',l.inventory_location_id,b.student_id,array[b.student_id],coalesce(r.reviewed_at,r.created_at),'/lifecycle?section=returns&focus='||r.id from reward_return_lines l join reward_returns r on r.id=l.return_id join reward_redemption_batches b on b.id=r.batch_id where r.status='approved' and l.condition='restockable' and l.received_quantity>0 and l.restocked_at is null
 union all select 'appeal',a.id,'review_appeal','Xử lý khiếu nại','admin',null,a.user_id,array[a.user_id],a.created_at,'/daily?focus='||a.id from submission_appeals a where a.status='open'
 union all select 'risk',s.id,'review_risk','Kiểm tra giao dịch bất thường','admin',b.inventory_location_id,s.user_id,array[s.user_id],s.created_at,'/ecopoints?section=submissions&focus='||s.id from recycling_submissions s left join bins b on b.id=s.bin_id where s.status='PENDING_REVIEW'
 union all select 'permission',g.id,case when g.legacy and g.ends_at is null then 'review_legacy' when g.ends_at<=now() then 'review_expired' else 'review_expiring' end,'Rà soát quyền nghiệp vụ','admin',g.inventory_location_id,g.user_id,array[g.user_id],case when g.ends_at is null then g.created_at when g.ends_at<=now() then g.ends_at else g.ends_at-interval '7 days' end,'/lifecycle?section=permissions&focus='||g.id from permission_grants g where g.status='active' and ((g.legacy and g.ends_at is null) or g.ends_at<=now()+interval '7 days')
 union all select 'benefit',r.id,'reconcile_benefit','Đối soát quyền lợi đã phát','admin',b.inventory_location_id,r.user_id,array_remove(array[r.user_id,r.created_by],null),r.created_at,'/lifecycle?section=linked&focus='||r.id from benefit_reconciliations r join reward_redemption_batches b on b.id=r.batch_id where r.status='open'
 union all select 'transfer',t.id,case t.status when 'submitted' then 'approve_transfer' when 'approved' then 'dispatch_transfer' when 'received' then 'close_transfer' else 'receive_transfer' end,'Xử lý điều chuyển quà',case t.status when 'submitted' then 'inventory.transfer.approve' when 'approved' then 'inventory.dispatch' when 'received' then 'inventory.transfer.approve' else 'inventory.receive' end,case when t.status in ('dispatched','partially_received') then t.destination_id else t.source_id end,null,array_remove(array[case when t.status='submitted' then t.requested_by when t.status in ('dispatched','partially_received','received') then t.dispatched_by else null end],null),t.created_at,'/inventory?transfer='||t.id from inventory_transfers t where t.status in ('submitted','approved','dispatched','partially_received','received')
 union all select 'transfer',t.id,'reconcile_transfer','Đối soát điều chuyển còn thiếu','inventory.transfer.approve',t.source_id,null,array[t.dispatched_by],t.created_at,'/inventory?transfer='||t.id from inventory_transfers t where t.status='partially_received'
 union all select 'count',c.id,case when c.counted_usable is null then 'record_count' else 'approve_count' end,'Kiểm kê tồn quà',case when c.counted_usable is null then 'inventory.count' else 'inventory.adjust.approve' end,c.location_id,null,case when c.counted_usable is null then '{}'::text[] else array[c.counted_by] end,c.created_at,'/inventory?count='||c.id from inventory_stocktakes c where c.status='counting';
create or replace function work_allowed(p_user text,p_work text) returns boolean language plpgsql as $$
declare w work_items%rowtype; begin
 select * into w from work_items where id=p_work;
 if not found or p_user=any(w.excluded_users) or not exists(select 1 from users where id=p_user and status='active') then return false; end if;
 if exists(select 1 from users where id=p_user and role='admin') then return true; end if;
 return w.required_permission<>'admin' and inventory_can(p_user,w.required_permission,w.location_id);
end; $$;
do $$ declare t text; begin
 foreach t in array array['reward_award_requests','reward_returns','reward_return_lines','submission_appeals','recycling_submissions','permission_grants','benefit_reconciliations','inventory_transfers','inventory_transfer_lines','inventory_stocktakes'] loop
  execute format('drop trigger if exists work_change on %I',t);
  execute format('create trigger work_change after insert or update or delete on %I for each row execute function queue_work_change()',t);
 end loop;
 foreach t in array array['work_items','work_item_events','work_queue_policies'] loop
  execute format('drop trigger if exists integrity_audit on %I',t);
  execute format('create trigger integrity_audit after insert or update or delete on %I for each row execute function record_audit_change()',t);
 end loop;
end; $$;
