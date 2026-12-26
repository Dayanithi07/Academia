"""Enforce fail-closed PostgreSQL RLS on tenant tables (P0-1)."""

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None

RLS_SCHOOL = "NULLIF(current_setting('app.current_school_id', true), '')"
RLS_BYPASS = "current_setting('app.rls_bypass', true) = 'on'"
LEGACY_SCHOOL = "current_setting('app.current_school_id', true)"

# (table, policy_name, school_column, cast_type)
STRICT_TENANT_POLICIES = (
    ("questions", "rls_questions_tenant_scoped", "school_id", "uuid"),
    ("exams", "rls_exams_tenant_scoped", "school_id", "uuid"),
    ("exam_attempts", "rls_exam_attempts_tenant_scoped", "school_id", "uuid"),
    ("attempt_events", "rls_attempt_events_tenant_scoped", "school_id", "uuid"),
    ("papers", "rls_papers_tenant_scoped", "school_id", "uuid"),
    ("duplicate_flags", "rls_duplicate_flags_tenant_scoped", "school_id", "uuid"),
    ("takedown_requests", "rls_takedown_requests_tenant_scoped", "source_school", "text"),
    ("audit_logs", "rls_audit_logs_tenant_scoped", "school", "text"),
    ("teacher_workspaces", "rls_teacher_workspaces_tenant_scoped", "school_id", "uuid"),
    ("workspace_members", "rls_workspace_members_tenant_scoped", "school_id", "uuid"),
    ("workspace_items", "rls_workspace_items_tenant_scoped", "school_id", "uuid"),
    ("workspace_comments", "rls_workspace_comments_tenant_scoped", "school_id", "uuid"),
)


def upgrade() -> None:
    for table, policy, col, cast_type in STRICT_TENANT_POLICIES:
        op.execute(f"DROP POLICY IF EXISTS {policy} ON {table}")
        expr = f"({RLS_BYPASS}) OR ({RLS_SCHOOL} IS NOT NULL AND {col} = {RLS_SCHOOL}::{cast_type})"
        op.execute(f"CREATE POLICY {policy} ON {table} USING ({expr}) WITH CHECK ({expr})")

    # schools & users: public SELECT for login/registration-options, strict writes
    op.execute("DROP POLICY IF EXISTS rls_schools_tenant_scoped ON schools")
    op.execute("CREATE POLICY rls_schools_read_all ON schools FOR SELECT USING (true)")
    schools_write = f"({RLS_BYPASS}) OR ({RLS_SCHOOL} IS NOT NULL AND id = {RLS_SCHOOL}::uuid)"
    op.execute(
        f"CREATE POLICY rls_schools_tenant_write ON schools FOR ALL USING ({schools_write}) WITH CHECK ({schools_write})"
    )

    op.execute("DROP POLICY IF EXISTS rls_users_tenant_scoped ON users")
    op.execute("CREATE POLICY rls_users_read_all ON users FOR SELECT USING (true)")
    users_write = f"({RLS_BYPASS}) OR ({RLS_SCHOOL} IS NOT NULL AND school_id = {RLS_SCHOOL}::uuid)"
    op.execute(
        f"CREATE POLICY rls_users_tenant_write ON users FOR ALL USING ({users_write}) WITH CHECK ({users_write})"
    )


def downgrade() -> None:
    op.execute("DROP POLICY IF EXISTS rls_users_tenant_write ON users")
    op.execute("DROP POLICY IF EXISTS rls_users_read_all ON users")
    op.execute(
        f"CREATE POLICY rls_users_tenant_scoped ON users USING ({LEGACY_SCHOOL} IS NULL OR school_id = {LEGACY_SCHOOL}::uuid)"
    )

    op.execute("DROP POLICY IF EXISTS rls_schools_tenant_write ON schools")
    op.execute("DROP POLICY IF EXISTS rls_schools_read_all ON schools")
    op.execute(
        f"CREATE POLICY rls_schools_tenant_scoped ON schools USING ({LEGACY_SCHOOL} IS NULL OR id = {LEGACY_SCHOOL}::uuid)"
    )

    for table, policy, col, cast_type in STRICT_TENANT_POLICIES:
        op.execute(f"DROP POLICY IF EXISTS {policy} ON {table}")
        op.execute(
            f"CREATE POLICY {policy} ON {table} USING ({LEGACY_SCHOOL} IS NULL OR {col} = {LEGACY_SCHOOL}::{cast_type})"
        )
