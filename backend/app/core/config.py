import os
from pathlib import Path

from dotenv import load_dotenv


BACKEND_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_DIR / ".env")


def setting(name: str, default: str | None = None) -> str | None:
    value = os.getenv(name, default)
    return value.strip() if value is not None else None


DATABASE_URL = setting("DATABASE_URL")
JWT_SECRET = setting("JWT_SECRET")
API_ORIGINS = [
    origin.strip()
    for origin in (setting("CORS_ORIGINS", "http://localhost:3000") or "").split(",")
    if origin.strip()
]
UPLOAD_DIR = Path(setting("UPLOAD_DIR", str(BACKEND_DIR / "uploads")) or BACKEND_DIR / "uploads").resolve()
MAX_UPLOAD_BYTES = int(setting("MAX_UPLOAD_BYTES", "15728640") or "15728640")
GEMINI_API_KEY = setting("GEMINI_API_KEY")
GEMINI_CHAT_MODEL = setting("GEMINI_CHAT_MODEL", "gemini-3.5-flash-lite") or "gemini-3.5-flash-lite"
GEMINI_EMBEDDING_MODEL = setting("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001") or "gemini-embedding-001"
EMBEDDING_DIMENSIONS = int(setting("EMBEDDING_DIMENSIONS", "1536") or "1536")
QDRANT_URL = (setting("QDRANT_URL") or "").rstrip("/")
QDRANT_API_KEY = setting("QDRANT_API_KEY")
QDRANT_COLLECTION = setting("QDRANT_COLLECTION", "studymind_gemini_chunks") or "studymind_gemini_chunks"
RAG_SCORE_THRESHOLD = float(setting("RAG_SCORE_THRESHOLD", "0.35") or "0.35")
RAG_TOP_K = int(setting("RAG_TOP_K", "5") or "5")
RAG_CHUNK_SIZE = int(setting("RAG_CHUNK_SIZE", "1200") or "1200")
RAG_CHUNK_OVERLAP = int(setting("RAG_CHUNK_OVERLAP", "200") or "200")
SMTP_HOST = setting("SMTP_HOST")
SMTP_PORT = int(setting("SMTP_PORT", "587") or "587")
SMTP_USER = setting("SMTP_USER")
SMTP_PASSWORD = setting("SMTP_PASSWORD")
SMTP_FROM = setting("SMTP_FROM")
FRONTEND_URL = (setting("FRONTEND_URL", "http://localhost:3000") or "http://localhost:3000").rstrip("/")
