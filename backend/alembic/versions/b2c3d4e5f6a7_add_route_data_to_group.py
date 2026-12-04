"""Add route_data JSONB column to groups

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-12-05 02:45:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "b2c3d4e5f6a7"
down_revision = "20231129_add_meetups"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("groups")}
    if "route_data" not in columns:
        op.add_column(
            "groups",
            sa.Column("route_data", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        )


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("groups")}
    if "route_data" in columns:
        op.drop_column("groups", "route_data")
