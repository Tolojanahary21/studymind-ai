from sqlalchemy import Column, Integer, String, ForeignKey, Text, DateTime
from sqlalchemy.orm import relationship
from app.core.time import utcnow

from app.db.database import Base


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, index=True)

    filename = Column(String, index=True, nullable=False)
    filepath = Column(String, nullable=False)

    content = Column(Text, nullable=False)
    processing_status = Column(String(24), nullable=False, default="pending", server_default="pending")
    processing_error = Column(String(500), nullable=True)

    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)

    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)

    # Relations ORM
    owner = relationship("User", back_populates="documents")

    quizzes = relationship(
        "Quiz",
        backref="document",
        cascade="all, delete-orphan"
    )
