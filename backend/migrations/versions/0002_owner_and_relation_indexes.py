"""Add indexes used by owner-scoped lookups and related-row queries.

Revision ID: 0002_owner_and_relation_indexes
Revises: 0001_safe_schema_setup
"""
from alembic import op
from sqlalchemy import inspect

revision = "0002_owner_and_relation_indexes"
down_revision = "0001_safe_schema_setup"
branch_labels = None
depends_on = None


INDEXES = {
    "documents": {"ix_documents_owner_id": "owner_id"},
    "quizzes": {"ix_quizzes_document_id": "document_id"},
    "questions": {"ix_questions_quiz_id": "quiz_id"},
    "quiz_attempts": {
        "ix_quiz_attempts_user_id": "user_id",
        "ix_quiz_attempts_quiz_id": "quiz_id",
    },
}


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    for table_name, indexes in INDEXES.items():
        if not inspector.has_table(table_name):
            continue
        columns = {column["name"] for column in inspector.get_columns(table_name)}
        existing = {index["name"] for index in inspector.get_indexes(table_name)}
        for index_name, column_name in indexes.items():
            if column_name in columns and index_name not in existing:
                op.create_index(index_name, table_name, [column_name], unique=False)


def downgrade() -> None:
    # Keep indexes and application data in place on downgrade.
    pass
