-- Extra demo state for the iPhone screenshots, on top of seed_utehy_demo_data.py.

-- A shift that is running now, so the volunteer can check in and open the scanner.
insert into duty_shifts (volunteer_id, bin_id, starts_at, ends_at, note)
values ('UTEHY_VOL_01', 'UTEHY_BIN_CANTEEN', now() - interval '1 hour', now() + interval '6 hours', 'Ca trực chụp màn hình');

-- The seed gives this waiting submission 25 minutes, which a slow run can outlast.
update recycling_submissions
set expired_at = now() + interval '6 hours'
where id = 'UTEHY_SUB_007' and status = 'CREATED';
