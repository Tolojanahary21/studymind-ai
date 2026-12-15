"""Create missing StudyMind tables and add document indexing state safely.

Revision ID: 0001_safe_schema_setup
Revises:
"""
from alembic import op
from sqlalchemy import Column, Integer, String, inspect, text

from app.db.database import Base
from app.models.conversation import ChatMessage, Conversation
from app.models.document import Document
from app.models.question import Question
from app.models.quiz import Quiz
from app.models.quiz_attempt import QuizAttempt
from app.models.user import User
from app.models.password_reset import PasswordResetToken

revision = "0001_safe_schema_setup"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    inspector = inspect(bind)
    if inspector.has_table("users"):
        column_names = {column["name"] for column in inspector.get_columns("users")}
        if "token_version" not in column_names:
            op.add_column("users", Column("token_version", Integer(), nullable=False, server_default=text("0")))
    if inspector.has_table("documents"):
        column_names = {column["name"] for column in inspector.get_columns("documents")}
        if "processing_status" not in column_names:
            op.add_column(
                "documents",
                Column("processing_status", String(24), nullable=False, server_default=text("'pending'")),
            )


def downgrade() -> None:
    # Deliberately non-destructive: application data and its schema are preserved.
    pass
