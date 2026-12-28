from pathlib import Path


SCHEMA_PATH = Path(__file__).parent / "local_db" / "schema.sql"
BOOTSTRAP_ADMIN_PATH = Path(__file__).parent / "local_db" / "bootstrap_admin.sql"
SMOKE_QR_FLOW_PATH = Path(__file__).parent / "local_db" / "smoke_qr_flow.sql"


def test_local_postgres_schema_is_standalone():
    sql = SCHEMA_PATH.read_text(encoding="utf-8").lower()

    forbidden_supabase_constructs = [
        "auth.uid",
        "auth.jwt",
        "storage.objects",
        "storage.buckets",
        "enable row level security",
        "create policy",
        "supabase_realtime",
    ]
    for forbidden in forbidden_supabase_constructs:
        assert forbidden not in sql


def test_local_postgres_schema_defines_operating_tables_and_rpc():
    sql = SCHEMA_PATH.read_text(encoding="utf-8").lower()

    required_tables = [
        "users",
        "avatar_presets",
        "bins",
        "waste_types",
        "predictions",
        "point_rules",
        "point_history",
        "feedback",
        "settings",
        "reward_categories",
        "rewards",
        "missions",
        "user_missions",
        "reward_redemptions",
        "recycling_submissions",
        "bin_collections",
        "qr_scan_logs",
        "proof_images",
    ]
    for table in required_tables:
        assert f"create table if not exists {table}" in sql

    assert "uploaded_by text references users(id) on delete set null" in sql
    assert "reviewed_by text references users(id) on delete set null" in sql
    assert "alter table predictions add column if not exists reviewed_by" in sql
    assert "alter table predictions add column if not exists reviewed_at" in sql
    assert "category_id text references reward_categories(id)" in sql
    assert "alter table rewards add column if not exists category_id" in sql

    required_functions = [
        "create_recycling_submission",
        "scan_recycling_qr",
        "confirm_recycling_submission",
        "reject_recycling_submission",
        "request_recycling_review",
    ]
    for function in required_functions:
        assert f"create or replace function {function}" in sql


def test_local_postgres_schema_uses_backend_supplied_actor_ids():
    sql = SCHEMA_PATH.read_text(encoding="utf-8").lower()

    assert "p_user_id text" in sql
    assert "p_volunteer_id text" in sql
    assert "p_scanned_by text" in sql

def test_local_postgres_has_bootstrap_admin_script_without_demo_rows():
    sql = BOOTSTRAP_ADMIN_PATH.read_text(encoding="utf-8").lower()

    assert "insert into users" in sql
    assert "role" in sql
    assert "admin" in sql
    assert "bins" not in sql
    assert "waste_types" not in sql
    assert "rewards" not in sql
    assert "missions" not in sql

def test_qr_smoke_flow_checks_qr_points_not_total_user_points():
    sql = SMOKE_QR_FLOW_PATH.read_text(encoding="utf-8").lower()

    assert "source = 'qr_submission'" in sql
    assert "expected 10 qr points" in sql
    assert "expected 10 points" not in sql


def test_stock_movement_uses_het_hang_title_for_zero_stock():
    # w3-4: when stock reaches 0 the notification title must say "đã hết hàng", not "sắp hết"
    sql = SCHEMA_PATH.read_text(encoding="utf-8")
    assert "Quà đã hết hàng" in sql, "Zero-stock title must be 'Quà đã hết hàng'"
    # the case expression must still mention the sắp-hết variant for non-zero low stock
    assert "Quà sắp hết" in sql, "Low-stock (non-zero) title must still be 'Quà sắp hết'"


def test_duty_shift_notification_names_ca_truc_tab():
    # M34: volunteer tab is named "Ca trực", not "Trực trạm"
    sql = SCHEMA_PATH.read_text(encoding="utf-8")
    assert "Mở mục Ca trực để xem." in sql, "Notification must reference the 'Ca trực' tab"
    assert "Mở mục Trực trạm để xem." not in sql, "Old 'Trực trạm' text must be removed"
