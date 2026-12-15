import json
import logging
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from fastapi import HTTPException

from app.core.config import GEMINI_API_KEY


logger = logging.getLogger(__name__)
API_ROOT = "https://generativelanguage.googleapis.com/v1beta"
API_REVISION = "2026-05-20"


def _provider_error(status_code: int, payload: dict, operation: str) -> HTTPException:
    error = payload.get("error", {}) if isinstance(payload, dict) else {}
    provider_status = error.get("status", "") if isinstance(error, dict) else ""
    logger.warning(
        "Gemini %s request rejected: http_status=%s provider_status=%s",
        operation,
        status_code,
        provider_status or "unknown",
    )

    if status_code in (401, 403):
        detail = "Gemini n'a pas autorisé cette requête. Vérifiez GEMINI_API_KEY et l'accès du projet au modèle."
        response_status = 502
    elif status_code == 404:
        detail = "Le modèle Gemini configuré est introuvable ou indisponible. Vérifiez son nom dans backend/.env."
        response_status = 502
    elif status_code == 429 or provider_status == "RESOURCE_EXHAUSTED":
        detail = "La limite ou le quota Gemini est atteint. Vérifiez les limites du projet et réessayez plus tard."
        response_status = 503
    elif status_code == 400:
        detail = f"Gemini a rejeté la requête {operation}. Vérifiez le modèle et les paramètres configurés."
        response_status = 502
    elif status_code >= 500:
        detail = "Le service Gemini rencontre un problème temporaire. Réessayez dans quelques instants."
        response_status = 503
    else:
        detail = f"Gemini a rejeté la requête {operation} (HTTP {status_code})."
        response_status = 502
    return HTTPException(status_code=response_status, detail=detail)


def post_json(path: str, payload: dict, *, operation: str, timeout: int = 45) -> dict:
    if not GEMINI_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="Gemini n'est pas configuré. Renseignez GEMINI_API_KEY dans backend/.env.",
        )

    request = Request(
        f"{API_ROOT}{path}",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": GEMINI_API_KEY,
            "Api-Revision": API_REVISION,
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            result = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        try:
            provider_payload = json.loads(exc.read().decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            provider_payload = {}
        raise _provider_error(exc.code, provider_payload, operation) from exc
    except (TimeoutError, URLError, OSError) as exc:
        logger.warning("Gemini %s request failed before a response was received", operation)
        raise HTTPException(status_code=503, detail="Gemini ne répond pas dans le délai prévu.") from exc
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="Gemini a retourné une réponse illisible.") from exc

    if not isinstance(result, dict):
        raise HTTPException(status_code=502, detail="Gemini a retourné une réponse invalide.")
    return result


def generate_text(
    *,
    model: str,
    system_instruction: str,
    input_text: str,
    max_output_tokens: int,
    json_mode: bool = False,
    response_schema: dict | None = None,
) -> str:
    payload = {
        "model": model,
        "system_instruction": system_instruction,
        "input": input_text,
        "generation_config": {"max_output_tokens": max_output_tokens},
        "store": False,
    }
    if json_mode:
        response_format = {"type": "text", "mime_type": "application/json"}
        if response_schema is not None:
            response_format["schema"] = response_schema
        payload["response_format"] = response_format

    result = post_json("/interactions", payload, operation="de génération")
    if result.get("status") == "failed":
        raise HTTPException(status_code=502, detail="Gemini n'a pas pu terminer la génération.")

    text_parts = []
    for step in result.get("steps", []):
        if step.get("type") != "model_output":
            continue
        for part in step.get("content", []):
            if part.get("type") == "text" and isinstance(part.get("text"), str):
                text_parts.append(part["text"])
    output = "\n".join(text_parts).strip()
    if not output:
        raise HTTPException(status_code=502, detail="Gemini a retourné une réponse vide.")
    return output


def embed_texts(texts: list[str], *, model: str, dimensions: int, task_type: str) -> list[list[float]]:
    if not texts:
        return []
    model_name = f"models/{quote(model, safe='-_.')}"
    payload = {
        "requests": [
            {
                "model": model_name,
                "content": {"parts": [{"text": text}]},
                "taskType": task_type,
                "outputDimensionality": dimensions,
            }
            for text in texts
        ]
    }
    result = post_json(
        f"/models/{quote(model, safe='-_.')}:batchEmbedContents",
        payload,
        operation="d'embedding",
        timeout=60,
    )
    embeddings = result.get("embeddings")
    if not isinstance(embeddings, list) or len(embeddings) != len(texts):
        raise HTTPException(status_code=502, detail="Gemini a retourné un nombre incorrect d'embeddings.")
    vectors = [item.get("values") for item in embeddings if isinstance(item, dict)]
    if len(vectors) != len(texts) or any(
        not isinstance(vector, list)
        or len(vector) != dimensions
        or any(not isinstance(value, (int, float)) for value in vector)
        for vector in vectors
    ):
        raise HTTPException(status_code=502, detail="Gemini a retourné des embeddings de dimension invalide.")
    return vectors
