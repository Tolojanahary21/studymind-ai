"""Store a safe indexing failure message on each document.

Revision ID: 0003_document_index_error
Revises: 0002_owner_and_relation_indexes
"""
from alembic import op
from sqlalchemy import Column, String, inspect

revision = "0003_document_index_error"
down_revision = "0002_owner_and_relation_indexes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if inspector.has_table("documents"):
        columns = {column["name"] for column in inspector.get_columns("documents")}
        if "processing_error" not in columns:
            op.add_column("documents", Column("processing_error", String(500), nullable=True))


def downgrade() -> None:
    # Keep diagnostic data and existing document records in place.
    pass
