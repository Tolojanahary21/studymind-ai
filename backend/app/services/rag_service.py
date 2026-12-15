from uuid import NAMESPACE_URL, uuid5

from app.core.config import (
    EMBEDDING_DIMENSIONS,
    GEMINI_EMBEDDING_MODEL,
)
from app.services.gemini_api import embed_texts
from app.services.document_service import DocumentService
from app.services.vector_store import QdrantStore


def _embed(texts: list[str], *, task_type: str) -> list[list[float]]:
    vectors: list[list[float]] = []
    for start in range(0, len(texts), 64):
        vectors.extend(
            embed_texts(
                texts[start : start + 64],
                model=GEMINI_EMBEDDING_MODEL,
                dimensions=EMBEDDING_DIMENSIONS,
                task_type=task_type,
            )
        )
    return vectors


class RagService:
    @staticmethod
    def index_document(document_id: int, owner_id: int, filename: str, text: str) -> None:
        chunks = DocumentService.split_into_chunks(text)
        vectors = _embed(chunks, task_type="RETRIEVAL_DOCUMENT")
        QdrantStore.ensure_collection()
        points = [
            {
                "id": str(uuid5(NAMESPACE_URL, f"studymind:{owner_id}:{document_id}:{index}")),
                "vector": vector,
                "payload": {
                    "owner_id": owner_id,
                    "document_id": document_id,
                    "filename": filename,
                    "chunk_index": index,
                    "text": chunk,
                },
            }
            for index, (chunk, vector) in enumerate(zip(chunks, vectors, strict=True))
        ]
        QdrantStore.upsert_chunks(points)

    @staticmethod
    def retrieve(question: str, owner_id: int) -> list[dict]:
        query_vector = _embed([question], task_type="RETRIEVAL_QUERY")[0]
        QdrantStore.ensure_collection()
        points = QdrantStore.search(query_vector, owner_id)
        sources = []
        for point in points:
            payload = point.get("payload", {})
            text = payload.get("text")
            filename = payload.get("filename")
            document_id = payload.get("document_id")
            if not text or not filename or document_id is None:
                continue
            sources.append(
                {
                    "document_id": document_id,
                    "filename": filename,
                    "chunk_index": payload.get("chunk_index", 0),
                    "text": text,
                    "score": point.get("score", 0),
                }
            )
        return sources


__all__ = ["RagService"]
