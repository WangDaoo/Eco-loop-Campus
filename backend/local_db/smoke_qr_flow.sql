begin;

update missions set status = 'inactive';

insert into users (id, name, email, role, status)
values
  ('E2E_STUDENT', 'E2E Student', 'e2e.student@local.test', 'student', 'active'),
  ('E2E_VOLUNTEER', 'E2E Volunteer', 'e2e.volunteer@local.test', 'volunteer', 'active');

insert into bins (id, name, bin_group, location, qr_code, status, capacity, map_x, map_y)
values ('E2E_BIN', 'E2E Bin', 'Tái chế', 'E2E Location', 'ECL-ST-E2E-BIN', 'active', 10, 50, 50);

insert into waste_types (id, name, unit, point_per_unit, status)
values ('E2E_PAPER', 'Giấy', 'kg', 5, 'active');

insert into duty_shifts (volunteer_id, bin_id, starts_at, ends_at, status, checked_in_at)
values ('E2E_VOLUNTEER', 'E2E_BIN', now() - interval '1 hour', now() + interval '1 hour', 'checked_in', now());

create temporary table _e2e_submission as
select create_recycling_submission(
  'E2E_STUDENT',
  'E2E_BIN',
  'E2E_PAPER',
  2,
  'local://e2e-initial-proof.jpg',
  'e2e-initial-proof'
) as payload;

do $$
declare
  v_payload jsonb;
  v_scan jsonb;
  v_confirm jsonb;
  v_submission_id text;
  v_qr_points integer;
  v_points integer;
begin
  select payload into v_payload from _e2e_submission;
  v_submission_id := v_payload ->> 'id';

  v_scan := scan_recycling_qr(v_payload ->> 'qrToken', 'E2E_VOLUNTEER', 'E2E_BIN');
  if v_scan ->> 'result' <> 'SUCCESS' then
    raise exception 'Expected SUCCESS, got %', v_scan;
  end if;

  insert into proof_images (submission_id, uploaded_by, image_url, status)
  values (v_submission_id, 'E2E_VOLUNTEER', 'local://e2e-proof.jpg', 'accepted');

  v_confirm := confirm_recycling_submission(v_submission_id, 'E2E_VOLUNTEER', 2, 'E2E smoke');
  if v_confirm ->> 'status' <> 'POINT_CONFIRMED' then
    raise exception 'Expected POINT_CONFIRMED, got %', v_confirm;
  end if;

  select coalesce(sum(points), 0) into v_qr_points
  from point_history
  where submission_id = v_submission_id
    and source = 'qr_submission';
  if v_qr_points <> 10 then
    raise exception 'Expected 10 QR points, got %', v_qr_points;
  end if;

  select points into v_points from users where id = 'E2E_STUDENT';
  if v_points < v_qr_points then
    raise exception 'Expected at least % points, got %', v_qr_points, v_points;
  end if;
end $$;

rollback;
