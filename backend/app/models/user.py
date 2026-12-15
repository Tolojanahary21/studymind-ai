from sqlalchemy import Column
from sqlalchemy import Integer
from sqlalchemy import String
from sqlalchemy.orm import relationship

from app.db.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)

    firstname = Column(String)

    lastname = Column(String)

    email = Column(String, unique=True)

    hashed_password = Column(String)
    token_version = Column(Integer, nullable=False, default=0, server_default="0")

    documents = relationship("Document", back_populates="owner")
    conversations = relationship("Conversation", back_populates="owner", cascade="all, delete-orphan")
