import json
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from fastapi import HTTPException

from app.core.config import (
    EMBEDDING_DIMENSIONS,
    QDRANT_API_KEY,
    QDRANT_COLLECTION,
    QDRANT_URL,
    RAG_SCORE_THRESHOLD,
    RAG_TOP_K,
)


class QdrantStore:
    @staticmethod
    def _request(method: str, path: str, body: dict | None = None) -> dict[str, Any]:
        if not QDRANT_URL:
            raise HTTPException(status_code=503, detail="Qdrant n'est pas configuré. Renseignez QDRANT_URL.")
        headers = {"Content-Type": "application/json"}
        if QDRANT_API_KEY:
            headers["api-key"] = QDRANT_API_KEY
        request = Request(
            f"{QDRANT_URL}{path}",
            data=json.dumps(body).encode("utf-8") if body is not None else None,
            headers=headers,
            method=method,
        )
        try:
            with urlopen(request, timeout=15) as response:
                return json.loads(response.read().decode("utf-8"))
        except HTTPError as exc:
            if exc.code == 404:
                return {"status": "not_found"}
            if exc.code == 409:
                return {"status": "conflict"}
            raise HTTPException(status_code=502, detail="Le service Qdrant a renvoyé une erreur.") from exc
        except (TimeoutError, URLError, OSError, json.JSONDecodeError) as exc:
            raise HTTPException(status_code=503, detail="Le service Qdrant est indisponible ou a dépassé le délai.") from exc

    @classmethod
    def ensure_collection(cls) -> None:
        path = f"/collections/{QDRANT_COLLECTION}"
        result = cls._request("GET", path)
        if result.get("status") == "not_found":
            created = cls._request(
                "PUT",
                path,
                {"vectors": {"size": EMBEDDING_DIMENSIONS, "distance": "Cosine"}},
            )
            if created.get("status") not in ("ok", "acknowledged"):
                if created.get("status") == "conflict":
                    return cls.ensure_collection()
                raise HTTPException(status_code=502, detail="La collection Qdrant n'a pas pu être créée.")
            return

        configured_size = result.get("result", {}).get("config", {}).get("params", {}).get("vectors", {}).get("size")
        if configured_size is not None and configured_size != EMBEDDING_DIMENSIONS:
            raise HTTPException(
                status_code=503,
                detail=(
                    f"La collection Qdrant utilise {configured_size} dimensions alors que le modèle configuré en produit "
                    f"{EMBEDDING_DIMENSIONS}. Corrigez la configuration sans supprimer la collection existante."
                ),
            )

    @classmethod
    def upsert_chunks(
        cls,
        points: list[dict[str, Any]],
    ) -> None:
        if points:
            cls._request("PUT", f"/collections/{QDRANT_COLLECTION}/points?wait=true", {"points": points})

    @classmethod
    def search(cls, vector: list[float], user_id: int) -> list[dict[str, Any]]:
        result = cls._request(
            "POST",
            f"/collections/{QDRANT_COLLECTION}/points/query",
            {
                "query": vector,
                "filter": {"must": [{"key": "owner_id", "match": {"value": user_id}}]},
                "limit": RAG_TOP_K,
                "with_payload": True,
                "score_threshold": RAG_SCORE_THRESHOLD,
            },
        )
        return result.get("result", {}).get("points", [])

    @classmethod
    def delete_document(cls, owner_id: int, document_id: int, *, required: bool = False) -> None:
        if not QDRANT_URL:
            if required:
                raise HTTPException(status_code=503, detail="Qdrant est requis pour supprimer l’index de ce document. Renseignez QDRANT_URL.")
            return
        cls._request(
            "POST",
            f"/collections/{QDRANT_COLLECTION}/points/delete?wait=true",
            {
                "filter": {
                    "must": [
                        {"key": "owner_id", "match": {"value": owner_id}},
                        {"key": "document_id", "match": {"value": document_id}},
                    ]
                }
            },
        )
